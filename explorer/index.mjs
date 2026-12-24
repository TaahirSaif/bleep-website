// The explorer on its own, without the site or the wallet gateway.
//   npm run explorer                     indexers and API together
//   npm run explorer -- index            indexers only: add bleep, sepolia or interchain to run just those
//   npm run explorer -- api              API only. Needs no write access to the database
//   npm run explorer -- reset            empty the index, after a development chain has been started over
import { createServer } from 'node:http';
import { createApi } from './api.mjs';
import { config } from './config.mjs';
import { openDb, wipe } from './db.mjs';
import { attachLive } from './live.mjs';
import { logger } from './log.mjs';
import { createNode } from './node.mjs';
import { startWorkers } from './workers.mjs';

const [mode = 'all', ...which] = process.argv.slice(2), log = logger('explorer');
if (!['all', 'index', 'api', 'reset'].includes(mode) || which.some((w) => !['bleep', 'sepolia', 'interchain'].includes(w))) { console.error('Usage: npm run explorer -- [index [bleep] [sepolia] [interchain] | api | reset]'); process.exit(1); }

const closers = [];
if (mode === 'reset') { const db = await openDb(config.db); await wipe(db); await db.close(); log.info('index emptied'); process.exit(0); }
if (mode !== 'api') { const db = await openDb(config.db); const stop = await startWorkers({ db, config, ...(which.length && { which }) }); closers.push(async () => { await stop(); await db.close(); }); }
if (mode !== 'index') {
  const db = await openDb(config.dbRead, { readOnly: true }), node = createNode(config.nodeUrl, 4000), cache = new Map(), visits = new Map();
  setInterval(() => { visits.clear(); cache.clear(); }, 60_000).unref();
  const read = (path) => { const hit = cache.get(path); if (hit && Date.now() - hit.at < 500) return hit.value; const value = node.get(path).then((data) => ({ status: 200, data })); if (cache.size > 500) cache.clear(); cache.set(path, { at: Date.now(), value }); return value; };
  const api = createApi({ db, read, config }), ip = (req) => (config.api.trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const server = createServer(async (req, res) => {
    const send = (status, type, body, headers = {}) => res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }).end(typeof body === 'string' ? body : JSON.stringify(body));
    const fail = (status, code, message, headers) => send(status, 'application/json', { error: { code, message } }, headers);
    try {
      const origin = req.headers.origin; if (origin && (config.api.allowedOrigins.includes('*') || config.api.allowedOrigins.includes(origin))) { res.setHeader('access-control-allow-origin', origin); res.setHeader('vary', 'origin'); }
      if (req.method !== 'GET') return fail(405, 'read_only', 'This API only reads.');
      const n = (visits.get(ip(req)) || 0) + 1; visits.set(ip(req), n); if (n > config.api.readsPerMinute) return fail(429, 'too_many_requests', 'Too many requests. Slow down a little.', { 'retry-after': '10' });
      const url = new URL(req.url, 'http://x'), r = await api.handle(decodeURIComponent(url.pathname), url.searchParams);
      send(r.status, r.type, r.body);
    } catch (e) { if (e instanceof URIError) return fail(400, 'bad_request', 'That address is not valid.'); log.error('request failed', { path: req.url.slice(0, 200), error: e.message }); fail(500, 'internal', 'The explorer could not answer that.'); }
  });
  closers.push(attachLive(server, { head: api.head, ip }), () => new Promise((done) => server.close(done)));
  server.listen(config.api.port, config.api.host, () => log.info('api ready', { port: config.api.port, database: db.dialect }));
}
setInterval(() => {}, 60_000); // with nothing to index yet, stay up and idle instead of exiting and being restarted
let leaving = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { if (leaving) return; leaving = true; setTimeout(() => process.exit(0), 8000).unref(); for (const close of closers) await close(); process.exit(0); });
process.on('disconnect', () => process.kill(process.pid, 'SIGTERM')); // started by the gateway, which has gone
