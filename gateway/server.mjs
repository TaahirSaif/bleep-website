// Serves the site and connects it to a BLEEP node. See "Connecting to a node" in README.md.
import { fork } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApi } from '../explorer/api.mjs';
import { config as explorerConfig } from '../explorer/config.mjs';
import { isPostgres, openDb } from '../explorer/db.mjs';
import { attachLive } from '../explorer/live.mjs';
import { parse } from '../explorer/node.mjs';
import { config as defaults } from './config.mjs';
import { createFaucet, FaucetError } from './faucet.mjs';
import { createNodeClient, NodeUnreachable } from './node-client.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = /^\/(?:[\w-]+\.html|(?:css|js|assets)\/[\w./-]+|robots\.txt|sitemap\.xml|whitepaper\.pdf)$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain', '.bin': 'application/octet-stream' };

// Only read-only routes that need no session. Everything else on the node stays private.
const READS = [
  /^\/rpc\/(health|telemetry|block\/latest|shards|index\/status|ai\/status|connect\/intents\/pending)$/,
  /^\/rpc\/economics\/(supply|fee|epoch\/\d+)$/,
  /^\/rpc\/(state|proof|tx\/nonce)\/[\w:.-]{1,128}$/,
  /^\/rpc\/tx\/(status|receipt)\/[0-9a-fA-F]{64}$/,
  /^\/rpc\/explorer\/(blocks|transactions|validators|block\/\w{1,64}|transaction\/[0-9a-fA-F]{64}|address\/[\w:.-]{1,128})$/,
  /^\/rpc\/validator\/(list|status\/[\w:.-]{1,128})$/,
  /^\/rpc\/pat\/(list|info\/[\w.-]{1,64}|balance\/[\w.-]{1,64}\/[\w:.-]{1,128})$/,
];
const CACHE_MS = 500, CACHE_MAX = 500, MAX_BODY = 160 * 1024;

function limiter(perMinute) {
  const windows = new Map();
  setInterval(() => windows.clear(), 60_000).unref();
  return (key) => { const n = (windows.get(key) || 0) + 1; windows.set(key, n); return n <= perMinute; };
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > MAX_BODY) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function createGateway(config = defaults, explorerDb = null) {
  const node = createNodeClient(config);
  const faucet = await createFaucet(config.faucet, node, config.dataDir);
  const readAllowed = limiter(config.limits.readsPerMinute), submitAllowed = limiter(config.limits.submitsPerMinute);
  const cache = new Map();

  const cachedRead = (path) => {
    const hit = cache.get(path);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    const promise = node.request(path);
    cache.delete(path);
    cache.set(path, { at: Date.now(), promise });
    promise.catch(() => cache.delete(path));
    return promise;
  };
  const clientIp = (req) => (config.trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress || 'unknown';

  const explorer = explorerDb && createApi({ db: explorerDb, config: explorerConfig, read: async (path) => { const r = await cachedRead(path); return { status: r.status, data: r.status === 200 ? parse(r.text) : null }; } });

  async function api(req, res, url) {
    const json = (status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
    const ip = clientIp(req), path = decodeURIComponent(url.pathname), address = url.searchParams.get('address');

    if (req.method === 'GET') {
      if (!readAllowed(ip)) return json(429, { error: 'Too many requests. Slow down a little.' }, { 'retry-after': '10' });
      if (path === '/gateway/status') {
        if (node.configured && !node.ready) node.getToken().catch((e) => { if (!(e instanceof NodeUnreachable)) console.error(`[session] ${e.message}`); });
        return json(200, { gateway: 1, label: config.label, submit: node.configured, session: node.ready, faucet: Boolean(faucet), explorer: Boolean(explorer) });
      }
      if (/^\/api(\/|$)/.test(path)) {
        if (!explorer) return json(503, { error: { code: 'no_explorer', message: 'This gateway has no explorer index.' } });
        const r = await explorer.handle(path, url.searchParams);
        return json(r.status, r.body, { 'content-type': r.type, 'x-content-type-options': 'nosniff' });
      }
      if (path === '/faucet/status' && faucet) return json(200, await faucet.status(address));
      if (path === '/faucet/status' || (READS.some((r) => r.test(path)) && !path.includes('..'))) {
        const r = await cachedRead(path + url.search);
        return json(r.status, r.text);
      }
    }
    if (req.method === 'POST') {
      if (!submitAllowed(ip)) return json(429, { error: 'Too many submissions. Wait a minute and try again.' }, { 'retry-after': '60' });
      const target = path.match(/^\/faucet\/(BLEEP[\w]+)$/);
      if (target && faucet) return json(200, await faucet.drip(target[1], ip));
      if (target) { const r = await node.request(path, { method: 'POST' }); return json(r.status, r.text); }
      if (path === '/rpc/tx') {
        if (!node.configured) return json(503, { error: 'This gateway has no node credentials, so it can only read.' });
        const r = await node.submit(await readBody(req));
        return json(r.status, r.text, r.retryAfter ? { 'retry-after': r.retryAfter } : {});
      }
    }
    return json(404, { error: 'Not available through this gateway.' });
  }

  async function site(req, res, url) {
    const path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    let file = join(ROOT, normalize(path)), status = 200;
    let info = PUBLIC.test(path) && !path.includes('..') ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) { file = join(ROOT, '404.html'); status = 404; info = await stat(file); }
    const etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
    if (status === 200 && req.headers['if-none-match'] === etag) return res.writeHead(304).end();
    res.writeHead(status, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': info.size, etag, 'cache-control': file.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://gateway');
      try { decodeURIComponent(url.pathname); } catch { throw Object.assign(new Error('That address is not valid.'), { status: 400 }); }
      const isApi = /^\/(rpc|faucet|gateway|api)(\/|$)/.test(url.pathname);
      const origin = req.headers.origin;
      if (isApi && origin && (config.allowedOrigins.includes('*') || config.allowedOrigins.includes(origin))) {
        res.setHeader('access-control-allow-origin', origin);
        res.setHeader('access-control-expose-headers', 'date, retry-after');
        res.setHeader('vary', 'origin');
        if (req.method === 'OPTIONS') return res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }).end();
      }
      if (isApi) await api(req, res, url);
      else if (config.serveSite && ['GET', 'HEAD'].includes(req.method)) await site(req, res, url);
      else res.writeHead(404).end();
    } catch (error) {
      if (res.headersSent) return res.destroy();
      const [status, body] = error instanceof FaucetError ? [error.status, { error: error.message, code: error.code, ...error.extra }]
        : error instanceof NodeUnreachable ? [502, { error: 'The BLEEP node is not answering.', code: 'node_unreachable' }]
          : error.status ? [error.status, { error: error.message }]
            : [502, { error: 'The gateway could not complete that request.', code: 'gateway_error' }];
      if (status === 502) console.error(`[gateway] ${req.method} ${req.url}: ${error.message}`);
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    }
  });
  if (explorer) server.on('close', attachLive(server, { head: explorer.head, ip: clientIp }));
  server.on('close', () => faucet?.close());
  return { server, node, faucet };
}

/** Runs the indexers beside the gateway, in a process of their own that is never given the gateway's secrets. */
function startIndexers() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(BLEEPSCAN_|SEPOLIA_|BLEEP_(NODE_URL|DATA_DIR|NETWORK_LABEL|CONNECT_CONTRACT)$|PG(USER|PASSWORD)$|PATH$|HOME$|NODE_ENV$|NODE_EXTRA_CA_CERTS$)/.test(k)));
  env.BLEEPSCAN_CHILD = '1'; // the settings are already here, so it has no need to open .env
  let child, stopping = false;
  const run = () => { child = fork(new URL('../explorer/index.mjs', import.meta.url), ['index'], { env, execArgv: ['--disable-warning=ExperimentalWarning'] }); child.on('exit', (code) => { if (!stopping) { console.error(`[explorer] indexers stopped (${code}), starting them again`); setTimeout(run, 3000); } }); };
  run();
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; child.kill(); setTimeout(() => process.exit(0), 500); });
}
/** The API reads through its own read-only connection, so nothing a visitor sends can change the index. */
async function openExplorer() {
  if (!isPostgres(explorerConfig.db)) await (await openDb(explorerConfig.db)).close(); // SQLite needs the file to exist first
  return openDb(explorerConfig.dbRead, { readOnly: true });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (defaults.indexer) startIndexers();
  const explorerDb = defaults.explorer ? await openExplorer().catch((e) => { console.error(`BLEEPscan is off: ${e.message}`); return null; }) : null;
  const { server, node, faucet } = await createGateway(defaults, explorerDb);
  server.listen(defaults.port, defaults.host, () => {
    console.log(`BLEEP gateway on http://${defaults.host}:${defaults.port} -> ${defaults.nodeUrl}`);
    console.log(faucet ? `Faucet account ${faucet.address}` : 'Faucet: no key set, forwarding to the node');
    if (!node.configured) console.log('Read-only: set BLEEP_ADMIN_DIR and BLEEP_ADMIN_SIGN_BIN, or BLEEP_GATEWAY_ID and BLEEP_GATEWAY_PASSWORD, to submit transactions');
    else node.getToken().then(() => console.log('Node session ready'), (e) => console.error(`Node session failed: ${e.message}`));
  });
}
