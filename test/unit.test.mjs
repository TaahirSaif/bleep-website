import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createGateway } from '../gateway/server.mjs';
import { bleep, toUnits } from '../js/units.js';
import { bytesToHex, newPhrase, phraseIsValid, signTransaction, txPayload, verifyAccountProof, verifyTransaction, walletFromPhrase } from '../src/lib/bleep.js';

const PHRASE = `${'abandon '.repeat(11)}about`;
const ADDRESS = 'BLEEP2c71545a33f2d179fdaa75726a007e18f5183e776'; // what `bleep-cli wallet import` gives for PHRASE

test('a recovery phrase gives the same address as bleep-cli', () => {
  assert.equal(walletFromPhrase(PHRASE).address, ADDRESS);
  assert.equal(walletFromPhrase(`  ${PHRASE.toUpperCase()}\n`).address, ADDRESS);
  assert.ok(phraseIsValid(newPhrase()));
  assert.throws(() => walletFromPhrase(`${'abandon '.repeat(11)}abandon`));
});

test('the transaction ID matches one a BLEEP node finalised', () => {
  const tx = { chain_id: 'BLEEP-Testnet', sender: 'BLEEP2dee1ced27ea0f53594cec5290cdaeb937b34e4e2', receiver: ADDRESS, amount: 1000000000n, fee: 1000n, timestamp: 1798039803, nonce: 0 };
  assert.equal(bytesToHex(txPayload(tx)), '804ea228b2d0621c44661e62cad35be9492863804c57fea4d8696588828fda87');
});

test('a signature covers every field', () => {
  const wallet = walletFromPhrase(PHRASE);
  const tx = { chain_id: 'T', sender: wallet.address, receiver: 'BLEEP2dee1ced27ea0f53594cec5290cdaeb937b34e4e2', amount: 5n, fee: 1n, timestamp: 1, nonce: 0 };
  const { signature } = signTransaction(tx, wallet);
  assert.equal(signature.length, 49_920);
  assert.ok(verifyTransaction(tx, signature));
  for (const change of [{ amount: 6n }, { fee: 2n }, { nonce: 1 }, { chain_id: 'U' }, { receiver: ADDRESS }, { timestamp: 2 }]) assert.equal(verifyTransaction({ ...tx, ...change }, signature), false);
});

test('amounts keep every digit', () => {
  assert.equal(toUnits('1.5'), 150000000n);
  assert.equal(toUnits('184467440737.09551615'), 18446744073709551615n);
  assert.equal(bleep('18446744073709551615'), '184,467,440,737.09551615');
  assert.equal(bleep(1), '0.00000001');
  assert.equal(toUnits(bleep(123456789012345678n)), 123456789012345678n);
  for (const bad of ['', '.', '-1', '1e5', '0.123456789', 'abc', '1.2.3']) assert.equal(toUnits(bad), null, bad);
});

test('an account proof fails if the node lies about the balance', () => {
  const siblings = Array(256).fill('00'.repeat(32));
  siblings[0] = 'ab'.repeat(32);
  const account = { address: ADDRESS, balance: '100', nonce: 0 };
  const { root } = verifyAccountProof(account, { exists: true, root: '', siblings });
  assert.ok(verifyAccountProof(account, { exists: true, root, siblings }).ok);
  assert.equal(verifyAccountProof({ ...account, balance: '101' }, { exists: true, root, siblings }).ok, false);
});

/* the gateway, against a stand-in node */
const dir = mkdtempSync(join(tmpdir(), 'gw-'));
writeFileSync(join(dir, 'key'), PHRASE);
const seen = { submits: [], logins: 0 }; let good = 'token-1';
const node = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (req.url === '/rpc/auth/login') { seen.logins++; return send(200, { token: good, expires_at: new Date(Date.now() + 3.6e6).toISOString() }); }
  if (req.url === '/rpc/tx') { if (req.headers.authorization !== `Bearer ${good}`) return send(401, { error: 'no' }); seen.submits.push(body); return body.includes('risky') ? send(403, { error: 'ai_advisory_rejected' }) : send(202, { tx_id: 'x', status: 'accepted_durable' }); }
  if (req.url === '/rpc/health') return send(200, { chain_id: 'T', height: 1 });
  if (req.url.startsWith('/rpc/state/')) return send(200, { balance: '5000000000', nonce: 3 });
  if (req.url.startsWith('/rpc/tx/nonce/')) return send(200, { nonce: 3 });
  send(200, { leaked: true });
});
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const gateway = await createGateway({
  nodeUrl: await listen(node), label: 'Test', dataDir: dir, serveSite: true, allowedOrigins: ['https://ok.example'], trustProxy: true,
  session: { id: 'gw', password: 'pw' }, faucet: { keyFile: join(dir, 'key'), drip: 1_000_000_000n, fee: 1000n, cooldownSecs: 60, perIp: 2 }, limits: { readsPerMinute: 1000, submitsPerMinute: 1000 },
});
const base = await listen(gateway.server);
after(() => { gateway.server.close(); node.close(); });
const to = (n) => `BLEEP2${String(n).padStart(40, '0')}`;
const drip = (address, ip) => fetch(`${base}/faucet/${address}`, { method: 'POST', headers: { 'x-forwarded-for': ip } });

test('only listed routes and public files get through', async () => {
  for (const path of ['/rpc/auth/audit', '/rpc/mint', '/rpc/tx/history', '/metrics', '/rpc/state/../auth/audit', '/rpc/state/..%2fauth%2faudit', '/rpc%2fauth%2faudit', '/package.json', '/.env', '/gateway/config.mjs', '/js/../package.json', '/js/%2e%2e/package.json', '/.git/config']) {
    const r = await fetch(base + path); assert.equal(r.status, 404, path); assert.ok(!(await r.text()).includes('leaked'));
  }
  assert.equal((await fetch(`${base}/rpc/auth/admin/challenge`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/rpc/%zz`)).status, 400);
  assert.equal((await (await fetch(`${base}/rpc/state/bleep%3Atreasury%3Atransaction-fees`)).json()).nonce, 3);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/rpc/health`)).status, 200);
});

test('transactions pass through byte for byte, and an expired session is renewed', async () => {
  const body = '{"amount":18446744073709551615}';
  assert.equal((await fetch(`${base}/rpc/tx`, { method: 'POST', body })).status, 202);
  assert.equal(seen.submits.at(-1), body);
  good = 'token-2'; // as if the node had restarted
  assert.equal((await fetch(`${base}/rpc/tx`, { method: 'POST', body })).status, 202);
  assert.equal(seen.logins, 2);
  assert.equal((await fetch(`${base}/rpc/tx`, { method: 'POST', body: 'risky' })).status, 403);
  assert.equal(seen.logins, 2, 'a refused transaction is not a reason to log in again');
  assert.equal((await fetch(`${base}/rpc/tx`, { method: 'POST', body: 'x'.repeat(200_000) })).status, 413);
});

test('only listed origins get CORS headers', async () => {
  const origin = async (o) => (await fetch(`${base}/rpc/health`, { headers: { origin: o } })).headers.get('access-control-allow-origin');
  assert.equal(await origin('https://ok.example'), 'https://ok.example');
  assert.equal(await origin('https://no.example'), null);
});

test('the faucet pays once per address, and a limited number per visitor', async () => {
  assert.equal((await drip('BLEEP2short', '1.1.1.1')).status, 400);
  const both = await Promise.all([drip(to(1), '1.1.1.1'), drip(to(1), '1.1.1.1')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 429]);
  const paid = JSON.parse(seen.submits.at(-1));
  assert.equal(paid.receiver, to(1)); assert.equal(paid.amount, 1_000_000_000); assert.equal(paid.nonce, 3);
  assert.ok(verifyTransaction(paid, new Uint8Array(Buffer.from(paid.signature, 'base64'))));
  const repeat = await drip(to(1), '9.9.9.9'); assert.equal(repeat.status, 429); assert.equal((await repeat.json()).code, 'cooldown');
  assert.equal((await drip(to(2), '1.1.1.1')).status, 200);
  assert.equal((await (await drip(to(3), '1.1.1.1')).json()).code, 'ip_limit');
});
