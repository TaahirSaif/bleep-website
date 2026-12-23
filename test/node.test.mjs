// Runs a new wallet through a live chain: faucet, transfer, receipt, proof, and the refusals that matter.
//   BLEEP_GATEWAY_URL=http://localhost:8080 npm run test:node
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newPhrase, signTransaction, verifyAccountProof, walletFromPhrase } from '../src/lib/bleep.js';

const base = (process.env.BLEEP_GATEWAY_URL || 'http://localhost:8080').replace(/\/+$/, '');
const call = async (path, init) => { const r = await fetch(base + path, init); return { status: r.status, data: await r.json() }; };
const get = async (path) => { const r = await call(path); assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.data)}`); return r.data; };
const body = (tx, signature) => JSON.stringify({ version: 2, ...tx, signature: Buffer.from(signature).toString('base64') });
const submit = (text) => call('/rpc/tx', { method: 'POST', body: text });
async function final(id) {
  for (let i = 0; i < 100; i++) { const r = await call(`/rpc/tx/receipt/${id}`); if (r.status === 200) return r.data; await new Promise((ok) => setTimeout(ok, 500)); }
  throw new Error(`${id} was not final after 50 seconds`);
}

test('a new wallet can be funded, spend, and prove its balance', { timeout: 180_000 }, async () => {
  const wallet = walletFromPhrase(newPhrase()), faucet = await get('/faucet/status');
  const dripped = await call(`/faucet/${wallet.address}`, { method: 'POST' });
  assert.equal(dripped.status, 200, JSON.stringify(dripped.data));
  await final(dripped.data.tx_id);
  assert.equal((await get(`/rpc/state/${wallet.address}`)).balance, faucet.drip_amount_micro);

  const { chain_id } = await get('/rpc/health');
  const tx = { chain_id, sender: wallet.address, receiver: faucet.address, amount: 150_000_000, fee: 1000, timestamp: Math.floor(Date.now() / 1000) + 4, nonce: 0 };
  const { id, signature } = signTransaction(tx, wallet);

  const forged = await submit(body({ ...tx, amount: 150_000_001 }, signature));
  assert.ok(forged.status >= 400, 'the node must refuse a changed amount');
  const sent = await submit(body(tx, signature));
  assert.equal(sent.status, 202, JSON.stringify(sent.data));
  assert.equal(sent.data.tx_id, id);
  assert.equal((await final(id)).execution_status, 'success');
  assert.ok((await submit(body(tx, signature))).status >= 400, 'the node must refuse a replay');

  const listed = await get(`/rpc/explorer/transactions?address=${wallet.address}`);
  assert.deepEqual(listed.transactions.map((t) => t.hash), [id, dripped.data.tx_id]);
  for (let i = 0; ; i++) {
    const [account, proof] = await Promise.all([get(`/rpc/state/${wallet.address}`), get(`/rpc/proof/${wallet.address}`)]);
    if (account.state_root !== proof.root && i < 10) continue;
    assert.equal(account.balance, String(BigInt(faucet.drip_amount_micro) - 150_001_000n));
    assert.ok(verifyAccountProof(account, proof).ok);
    assert.equal(verifyAccountProof({ ...account, balance: '1' }, proof).ok, false);
    break;
  }
});
