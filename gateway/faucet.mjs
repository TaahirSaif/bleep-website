// A running BLEEP chain refuses out-of-band credits (POST /faucet answers 409), so every drip here is an
// ordinary signed transfer from a funded account. It goes through /rpc/tx and shows up in the explorer.
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

export const ADDRESS = /^BLEEP[12][0-9a-f]{40}$/;
const now = () => Math.floor(Date.now() / 1000);

export class FaucetError extends Error {
  constructor(status, code, message, extra = {}) { super(message); Object.assign(this, { status, code, extra }); }
}

export async function createFaucet(settings, node, dataDir) {
  if (!settings.keyFile && !settings.phrase) return null;
  const file = join(dataDir, 'faucet.json');
  let store = { salt: randomBytes(16).toString('hex'), claims: {}, ips: {}, total: 0 };
  try { store = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }
  const save = () => {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.tmp`, JSON.stringify(store), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  const prune = () => {
    const live = (at) => now() - at < settings.cooldownSecs;
    for (const [k, c] of Object.entries(store.claims)) if (!live(c.at)) delete store.claims[k];
    for (const [k, times] of Object.entries(store.ips)) { store.ips[k] = times.filter(live); if (!store.ips[k].length) delete store.ips[k]; }
  };
  const hashIp = (ip) => createHmac('sha256', store.salt).update(ip).digest('hex').slice(0, 24);

  const worker = new Worker(new URL('./sign.worker.mjs', import.meta.url), { workerData: { phrase: (settings.phrase || readFileSync(settings.keyFile, 'utf8')).trim() } });
  worker.unref();
  const jobs = new Map();
  let ids = 0;
  const address = await new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('message', (m) => { worker.on('message', (r) => { jobs.get(r.id)(r); jobs.delete(r.id); }); resolve(m.address); });
  });
  const sign = (tx) => new Promise((resolve) => { const id = ++ids; jobs.set(id, resolve); worker.postMessage({ id, tx }); });

  let tail = Promise.resolve();
  const inFlight = new Set(), inFlightIps = new Map();

  async function send(receiver) {
    const [health, account, next] = await Promise.all(['/rpc/health', `/rpc/state/${address}`, `/rpc/tx/nonce/${address}`].map(async (p) => {
      const r = await node.request(p);
      if (r.status !== 200) throw new FaucetError(503, 'node_unavailable', 'The node could not answer. Try again in a moment.');
      return JSON.parse(r.text);
    }));
    if (BigInt(account.balance) < settings.drip + settings.fee) throw new FaucetError(503, 'faucet_empty', 'The faucet account has run out of test BLEEP.');
    // Signing and queueing can take a while on a busy node, and the node only accepts
    // timestamps inside a ±30s replay window. Re-stamp and re-sign if it goes stale.
    for (let attempt = 0; ; attempt++) {
      const tx = { chain_id: health.chain_id, sender: address, receiver, amount: settings.drip, fee: settings.fee, timestamp: now() + 4, nonce: next.nonce };
      const { tx: id, signature } = await sign(tx);
      const body = `{"version":2,"chain_id":${JSON.stringify(tx.chain_id)},"sender":"${address}","receiver":"${receiver}","amount":${tx.amount},"fee":${tx.fee},"timestamp":${tx.timestamp},"nonce":${tx.nonce},"signature":"${signature}"}`;
      const r = await node.submit(body);
      if (r.status === 202) return id;
      if (!(attempt < 2 && r.status === 400 && r.text.includes('timestamp'))) {
        console.error(`[faucet] node refused drip: ${r.status} ${r.text.slice(0, 200)}`);
        throw new FaucetError(r.status === 429 ? 503 : 502, 'node_refused', 'The node did not accept the faucet transfer. Try again in a moment.');
      }
    }
  }

  async function drip(receiver, ip) {
    if (!ADDRESS.test(receiver)) throw new FaucetError(400, 'bad_address', 'That is not a BLEEP address.');
    if (receiver === address) throw new FaucetError(400, 'bad_address', 'That is the faucet’s own address.');
    prune();
    const claim = store.claims[receiver], key = hashIp(ip), used = store.ips[key] || [];
    const wait = claim && settings.cooldownSecs - (now() - claim.at);
    if (wait > 0) throw new FaucetError(429, 'cooldown', 'This address has already been funded today.', { retry_after_secs: wait, tx_id: claim.tx });
    if (inFlight.has(receiver)) throw new FaucetError(429, 'in_progress', 'A transfer to this address is already on its way.', { retry_after_secs: 5 });
    if (used.length + (inFlightIps.get(key) || 0) >= settings.perIp) throw new FaucetError(429, 'ip_limit', 'Your network has reached today’s faucet limit.', { retry_after_secs: Math.max(1, settings.cooldownSecs - (now() - (used[0] ?? now()))) });
    inFlight.add(receiver);
    inFlightIps.set(key, (inFlightIps.get(key) || 0) + 1);
    try {
      const run = tail.then(() => send(receiver)); // one at a time: each transfer needs the next nonce
      tail = run.catch(() => {});
      const tx_id = await run;
      store.claims[receiver] = { at: now(), tx: tx_id };
      (store.ips[key] ??= []).push(now());
      store.total++;
      save();
      return { address: receiver, tx_id, amount_micro: settings.drip.toString(), cooldown_secs: settings.cooldownSecs };
    } finally {
      inFlight.delete(receiver);
      const left = inFlightIps.get(key) - 1;
      if (left) inFlightIps.set(key, left); else inFlightIps.delete(key);
    }
  }

  async function status(forAddress) {
    const r = await node.request(`/rpc/state/${address}`);
    const balance = r.status === 200 ? JSON.parse(r.text).balance : '0';
    prune();
    const claim = forAddress && store.claims[forAddress];
    return {
      enabled: BigInt(balance) >= settings.drip + settings.fee, address, balance_micro: balance, drip_amount_micro: settings.drip.toString(),
      cooldown_secs: settings.cooldownSecs, total_drips: store.total,
      ...(forAddress && { next_drip_in_secs: claim ? Math.max(0, settings.cooldownSecs - (now() - claim.at)) : 0, last_tx_id: claim?.tx ?? null }),
    };
  }
  return { address, drip, status, close: () => worker.terminate() };
}
