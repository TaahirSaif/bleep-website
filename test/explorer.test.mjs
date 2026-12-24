// The explorer against a stand-in BLEEP node and a stand-in Sepolia, both of which can be told to misbehave.
// Runs on SQLite, and on PostgreSQL too when TEST_POSTGRES_URL is set (npm run test:postgres).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import WebSocket from 'ws';
import { createApi } from '../explorer/api.mjs';
import { ChainChanged, createBleepIndexer } from '../explorer/bleep-indexer.mjs';
import { openDb, seconds, wipe } from '../explorer/db.mjs';
import { createCorrelator } from '../explorer/interchain.mjs';
import { resolve, stages } from '../explorer/lifecycle.mjs';
import { attachLive } from '../explorer/live.mjs';
import { createNode, feeOf } from '../explorer/node.mjs';
import { createEth, createSepoliaIndexer, decodeEvent, SEPOLIA, selector, topic } from '../explorer/sepolia.mjs';
import { supervise } from '../explorer/workers.mjs';
import { bytesToHex, txPayload } from '../src/lib/bleep.js';

const quiet = { info() {}, warn() {}, error() {} };
const sha = (...x) => createHash('sha256').update(x.join('|')).digest('hex');
const A = `BLEEP2${'a'.repeat(40)}`, B = `BLEEP2${'b'.repeat(40)}`, C = `BLEEP1${'c'.repeat(40)}`;
const PROPOSER = 'd'.repeat(128), CONTRACT = `0x${'c0'.repeat(20)}`, TO = `0x${'11'.repeat(20)}`;

/* ---- lifecycle rules ---- */
describe('interchain status', () => {
  test('a proof that is pending is never verified', () => {
    for (const destination of ['unwatched', 'unseen', 'delivered', 'reverted']) {
      const r = resolve({ source: 'ZKProofPending', destination });
      assert.equal(r.verification, 'pending'); assert.notEqual(r.status, 'verified'); assert.notEqual(r.status, 'completed');
    }
    const steps = stages({ source_state: 'ZKProofPending', destination_state: 'unseen', relay: 'claimed' }, []);
    assert.equal(steps.find((s) => s.name.startsWith('Proof')).state, 'pending');
  });
  test('nothing BLEEP says is enough for completed', () => {
    for (const source of [null, 'Created', 'EscrowLocked', 'AuctionOpen', 'BidAccepted', 'ExecutionStarted', 'ExecutionCompleted', 'ZKProofPending', 'ZKProofVerified', 'Settled', 'Failed', 'Expired', 'Refunded'])
      for (const destination of ['unwatched', 'unseen', 'reverted']) assert.notEqual(resolve({ source, destination, claimed: true }).status, 'completed', `${source}/${destination}`);
  });
  test('completed needs both chains', () => {
    assert.equal(resolve({ source: 'Settled', destination: 'delivered' }).status, 'completed');
    for (const source of [null, 'Created', 'ExecutionCompleted', 'ZKProofPending', 'ZKProofVerified']) assert.equal(resolve({ source, destination: 'delivered' }).status, 'relayed');
    const wrong = resolve({ source: 'Settled', destination: 'delivered', mismatch: 'wrong address' });
    assert.equal(wrong.status, 'relayed'); assert.equal(wrong.warning, 'wrong address');
  });
  test('when the two chains disagree, it says so', () => {
    const r = resolve({ source: 'Expired', destination: 'delivered' }); assert.equal(r.status, 'expired'); assert.match(r.warning, /succeeded on Sepolia/);
    assert.match(resolve({ source: 'Settled', destination: 'unseen' }).warning, /no delivery has been seen/);
    assert.equal(resolve({ source: 'ExecutionCompleted', destination: 'reverted' }).status, 'failed');
  });
  test('a claimed delivery is a claim', () => {
    const m = { source_state: 'ExecutionCompleted', destination_state: 'unseen', relay: 'claimed', claimed_tx: '0x1' }, s = stages(m, []);
    assert.equal(s[3].state, 'claimed'); assert.equal(s[3].by, 'node'); assert.equal(s[4].state, 'waiting');
    assert.equal(stages({ ...m, destination_state: 'unwatched' }, [])[4].state, 'unknown');
  });
});

/* ---- stand-ins ---- */
function fakeNode() {
  const chain = { id: 'TEST', blocks: [], hidden: new Set(), intents: [], states: {}, down: false, receiptsDown: false, calls: 0, methods: new Set() };
  const tx = (sender, receiver, amount, fee, nonce, height) => { const t = { chain_id: chain.id, sender, receiver, amount: String(amount), timestamp: 1000 + height, nonce, block_height: height }; return { ...t, hash: bytesToHex(txPayload({ ...t, fee })) }; };
  chain.add = (transfers = [], fork = '') => {
    const height = chain.blocks.length, previous = chain.blocks.at(-1);
    const transactions = transfers.map(([s, r, a, f, n]) => tx(s, r, a, f, n, height));
    chain.blocks.push({ height, hash: sha(height, previous?.hash, fork, transactions.map((t) => t.hash)), previous_hash: previous?.hash ?? '0', tx_count: transactions.length, epoch: 0, timestamp: height ? 1000 + height : 0, proposer: height ? PROPOSER : null, merkle_root: '', consensus_mode: 'PosNormal', protocol_version: 6, shard_id: 0, transactions });
    return transactions;
  };
  const show = ({ transactions, ...b }) => b;
  const server = createServer((req, res) => {
    chain.calls++; chain.methods.add(req.method);
    if (chain.down) return req.socket.destroy();
    const url = new URL(req.url, 'http://n'), p = url.pathname, send = (status, data) => res.writeHead(status).end(JSON.stringify(data)), visible = chain.blocks.filter((b) => !chain.hidden.has(b.height)), tip = visible.at(-1);
    let m;
    if (p === '/rpc/health') return send(200, { status: 'ok', height: tip.height, tip_hash: chain.torn ? visible.at(-2).hash : tip.hash, chain_id: chain.id, peers: 3, pool_pending_count: 0, blocks_per_min_5m: 60, tip_age_secs: 1, version: 'x' });
    if (p === '/rpc/explorer/blocks') { const before = Number(url.searchParams.get('before') ?? Infinity), limit = Math.min(100, Number(url.searchParams.get('limit'))); return send(200, { blocks: visible.filter((b) => b.height < before).reverse().slice(0, limit).map(show) }); }
    if ((m = p.match(/^\/rpc\/explorer\/block\/(\w+)$/))) { const b = visible.find((x) => x.hash === m[1] || String(x.height) === m[1]); return b ? send(200, { block: show(b), transactions: b.transactions }) : send(404, { error: 'no' }); }
    if ((m = p.match(/^\/rpc\/tx\/receipt\/(\w+)$/))) { const b = visible.find((x) => x.transactions.some((t) => t.hash === m[1])); return b && !chain.receiptsDown ? send(200, { transaction_hash: m[1], status: 'finalized', execution_status: 'success', block_height: b.height, block_hash: b.hash, state_root: 'r' }) : send(404, { error: 'no' }); }
    if ((m = p.match(/^\/rpc\/explorer\/address\/(.+)$/))) return res.writeHead(200).end(`{"address":"${m[1]}","balance":18446744073709551615,"nonce":1,"block_height":${tip.height}}`);
    if (p === '/rpc/explorer/validators') return send(200, { validators: [{ id: PROPOSER.slice(0, 16), stake: '500', status: 'Active', reputation: 0.5, joined_epoch: 0, total_slashed: '0', can_participate: true }, { id: 'e'.repeat(16), stake: '1500', status: 'Active', reputation: 0.5, joined_epoch: 2, total_slashed: '0', can_participate: false }] });
    if (p === '/rpc/economics/supply') return send(200, { circulating_supply: '100', total_burned: '5' });
    if (p === '/rpc/economics/fee') return send(200, { current_base_fee: '1000' });
    if (p === '/rpc/pat/list') return send(200, { tokens: [] });
    if (p === '/rpc/connect/intents/pending') return send(200, { intents: chain.intents });
    if ((m = p.match(/^\/rpc\/connect\/intent\/(\w+)$/))) return chain.states[m[1]] ? send(200, { intent_id: m[1], ...chain.states[m[1]] }) : send(404, { error: 'Intent not found' });
    if ((m = p.match(/^\/rpc\/tx\/status\/(\w+)$/))) return send(200, { status: m[1] === 'ab'.repeat(32) ? 'pending' : 'not_found' });
    send(404, { error: 'no route' });
  });
  return { chain, server };
}
const pad = (v) => BigInt(v).toString(16).padStart(64, '0');
function fakeSepolia() {
  const s = { chain: SEPOLIA, head: 100, blocks: new Map(), down: false, code: '0x60', fork: '' };
  const h = (n) => `0x${n.toString(16)}`, blockHash = (n) => `0x${sha('sepolia', n, n > 60 ? s.fork : '')}`;
  s.deliver = (n, id, { ok = true, recipient = TO, amount = 1000n } = {}) => {
    const hash = `0x${sha('stx', n, id, ok, amount, recipient)}`, list = s.blocks.get(n) ?? []; s.blocks.set(n, list);
    list.push({ hash, blockNumber: h(n), from: TO, to: CONTRACT, input: `${selector.fulfillIntent}${id}${pad(recipient)}${pad(1)}${pad(0)}`, ok, logs: ok ? [{ address: CONTRACT, topics: [topic.IntentFulfilled, `0x${id}`, `0x${pad(recipient)}`], data: `0x${pad(amount)}${pad(0)}${pad(1700)}`, blockNumber: h(n), transactionHash: hash, logIndex: h(list.length), get blockHash() { return blockHash(n); } }] : [] });
    return hash;
  };
  const all = () => [...s.blocks.values()].flat(), block = (n, full) => ({ number: h(n), hash: blockHash(n), timestamp: h(5000 + n * 12), transactions: full ? s.blocks.get(n) ?? [] : [] });
  const answers = {
    eth_chainId: () => h(s.chain), eth_getCode: () => s.code, eth_call: () => `0x${pad(SEPOLIA)}`, eth_blockNumber: () => h(s.head),
    eth_getBlockByNumber: ([n, full]) => (Number(n) <= s.head ? block(Number(n), full) : null),
    eth_getLogs: ([f]) => all().filter((t) => Number(t.blockNumber) >= Number(f.fromBlock) && Number(t.blockNumber) <= Number(f.toBlock)).flatMap((t) => t.logs),
    eth_getTransactionReceipt: ([tx]) => { const t = all().find((x) => x.hash === tx); return t ? { status: t.ok ? '0x1' : '0x0', to: t.to, blockNumber: t.blockNumber } : null; },
  };
  const server = createServer(async (req, res) => {
    if (s.down) return req.socket.destroy();
    let body = ''; for await (const c of req) body += c; const { id, method, params } = JSON.parse(body);
    res.end(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method](params) }));
  });
  return { sepolia: s, server };
}
const listen = (server) => new Promise((ok) => { server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)); });

test('a fee is only reported when it reproduces the transaction ID', () => {
  const t = { chain_id: 'T', sender: A, receiver: B, amount: '18446744073709551615', timestamp: 5, nonce: 7 }, hash = bytesToHex(txPayload({ ...t, fee: 4321 }));
  assert.equal(feeOf({ ...t, hash }), '4321');
  assert.equal(feeOf({ ...t, amount: '1', hash }), null);
});
test('events that aren’t shaped like BleepFulfill’s are ignored', () => {
  assert.equal(decodeEvent({ topics: [topic.IntentFulfilled], data: '0x' }), null);
  assert.equal(decodeEvent({ topics: ['0x00'], data: '0x' }), null);
});

/* ---- everything that touches the database ---- */
const targets = [['SQLite', join(mkdtempSync(join(tmpdir(), 'ex-')), 'x.db')]];
if (process.env.TEST_POSTGRES_URL) targets.push(['PostgreSQL', process.env.TEST_POSTGRES_URL]);
for (const [label, url] of targets) describe(`explorer on ${label}`, () => {
  const { chain, server: nodeServer } = fakeNode(), { sepolia, server: ethServer } = fakeSepolia();
  let db, reader, node, eth, config, api;
  const indexer = (over = {}) => createBleepIndexer({ db, node, log: quiet, config: { ...config, ...over } });
  const get = async (path) => { const u = new URL(path, 'http://x'); const r = await api.handle(u.pathname, u.searchParams); return { status: r.status, ...JSON.parse(JSON.stringify(r.body)) }; }; // as a visitor would get it
  const ok = async (path) => { const r = await get(path); assert.equal(r.status, 200, `${path}: ${JSON.stringify(r)}`); return r; };
  const fresh = () => { api = createApi({ db: reader, config, read: async (path) => ({ status: 200, data: await node.get(path) }) }); };
  before(async () => {
    node = createNode(await listen(nodeServer), 1000); eth = createEth(await listen(ethServer));
    db = await openDb(url); await wipe(db); reader = await openDb(url, { readOnly: true });
    config = { label: 'Test', maxRewind: 1000, reconcileSecs: 0, sepolia: { rpcUrl: 'x', contract: CONTRACT, startBlock: 1, confirmations: 6 } };
    for (let i = 0; i < 250; i++) chain.add(i === 3 ? [[A, B, 100, 1000, 0], [B, C, '9007199254740993', 77, 0]] : i === 240 ? [[A, B, 5, 1, 1]] : []);
    fresh();
  });
  after(async () => { nodeServer.closeAllConnections(); nodeServer.close(); ethServer.closeAllConnections(); ethServer.close(); await reader.close(); await db.close(); });

  test('copies the chain from its first block', async () => {
    await indexer()();
    const s = await ok('/api/stats'); assert.equal(s.data.height, 249); assert.equal(s.data.blocks, 250); assert.equal(s.data.transactions, 3);
    const b = await ok('/api/blocks/3'); assert.equal(b.data.hash, chain.blocks[3].hash); assert.equal(b.data.transactions.length, 2);
    assert.equal((await ok('/api/blocks/0')).data.previous_hash, '0');
    const t = (await ok(`/api/transactions/${chain.blocks[3].transactions[1].hash}`)).data;
    assert.equal(t.amount, '9007199254740993'); assert.equal(t.fee, '77'); assert.equal(t.id_checked, true); assert.equal(t.receipt.execution_status, 'success'); assert.equal(t.confirmations, 247);
  });
  test('running again changes nothing', async () => {
    const count = () => db.one('SELECT (SELECT COUNT(*) FROM blocks) AS b, (SELECT COUNT(*) FROM transactions) AS t, (SELECT SUM(sent) + SUM(received) FROM accounts) AS a');
    const was = await count();
    await indexer()(); await indexer()();
    await db.setState('bleep', { ...(await db.state('bleep')), height: 100, hash: chain.blocks[100].hash }); // as if the checkpoint had been lost
    await indexer()();
    assert.deepEqual(await count(), was); assert.equal((await db.state('bleep')).height, 249);
  });
  test('picks up where it stopped, and rides out a node that goes away', async () => {
    chain.down = true; await assert.rejects(indexer()(), /unreachable/);
    chain.down = false; const calls = chain.calls; chain.add([[B, A, 1, 1000, 1]]); await indexer({ reconcileSecs: 9e9 })();
    assert.equal((await db.state('bleep')).height, 250); assert.ok(chain.calls - calls < 20, 'it should not read the whole chain again');
  });
  test('a crash half way through a block leaves nothing behind', async () => {
    await assert.rejects(db.tx(async (t) => { await t.insert('blocks', { height: 9999, hash: 'x', tx_count: 0, timestamp: 1, indexed_at: 1 }); throw new Error('crash'); }), /crash/);
    assert.equal(await db.one('SELECT 1 AS x FROM blocks WHERE height = 9999'), null);
  });
  test('a missing receipt is left empty, then filled in later', async () => {
    chain.receiptsDown = true; const [t] = chain.add([[A, C, 9, 1000, 2]]); await indexer({ reconcileSecs: 9e9 })();
    assert.equal((await ok(`/api/transactions/${t.hash}`)).data.receipt, null);
    chain.receiptsDown = false; await indexer()();
    assert.equal((await ok(`/api/transactions/${t.hash}`)).data.receipt.status, 'finalized');
  });
  test('blocks the node can’t supply are listed as missing, then filled', async () => {
    for (let i = 0; i < 5; i++) chain.add(i === 2 ? [[A, B, 3, 1000, 3]] : []);
    const top = chain.blocks.length - 1; chain.hidden = new Set([top - 3, top - 2]);
    await indexer({ reconcileSecs: 9e9 })();
    assert.deepEqual((await ok('/api/network')).data.index.missing_blocks, [{ from_height: top - 3, to_height: top - 2 }]);
    assert.equal((await get(`/api/blocks/${top - 2}`)).status, 404);
    chain.hidden = new Set(); await indexer()();
    assert.deepEqual((await ok('/api/network')).data.index.missing_blocks, []); assert.equal((await ok(`/api/blocks/${top - 2}`)).data.transactions.length, 1);
  });
  test('when blocks are replaced, what was counted from them goes too', async () => {
    const removed = chain.blocks.splice(-4).flatMap((b) => b.transactions); assert.ok(removed.length);
    for (let i = 0; i < 6; i++) chain.add(i === 1 ? [[C, A, 2, 1000, 0]] : [], 'fork');
    await indexer()(); await indexer()();
    const s = (await db.state('bleep')); assert.equal(s.hash, chain.blocks.at(-1).hash); assert.equal(s.rewinds, 1);
    fresh(); const now = (await ok('/api/stats')).data; const real = chain.blocks.flatMap((b) => b.transactions);
    assert.equal(now.transactions, real.length); assert.equal(now.blocks, chain.blocks.length); assert.equal((await get(`/api/transactions/${removed[0].hash}`)).status, 404);
    const c = (await ok(`/api/accounts/${A}`)).data;
    assert.equal(c.sent, real.filter((t) => t.sender === A).length); assert.equal(c.received, real.filter((t) => t.receiver === A).length);
    assert.equal((await ok('/api/validators?sort=blocks')).data[0].blocks_proposed, chain.blocks.length - 1);
  });
  test('a new height with an old hash is not a replaced block', async () => {
    const before = await db.state('bleep'); chain.torn = true; await indexer()(); chain.torn = false;
    const now = await db.state('bleep'); assert.equal(now.height, before.height); assert.equal(now.hash, before.hash); assert.equal(now.rewinds, before.rewinds);
  });
  test('stops, and keeps its data, if the whole chain is replaced', async () => {
    const real = chain.blocks; chain.blocks = []; for (let i = 0; i < 300; i++) chain.add([], i ? 'other' : '');
    await assert.rejects(indexer({ maxRewind: 100 })(), ChainChanged);
    const id = chain.id; chain.blocks = real; chain.id = 'OTHER'; await assert.rejects(indexer()(), /this index is for TEST/); chain.id = id;
    await indexer()(); assert.equal((await db.state('bleep')).blocks, real.length);
  });
  test('a balance keeps every digit, and falls back to the index when the node is away', async () => {
    const live = (await ok(`/api/accounts/${A}`)).data.balance; assert.equal(live.amount, '18446744073709551615'); assert.equal(live.source, 'node');
    chain.down = true; fresh();
    const saved = (await ok(`/api/accounts/${A}`)).data.balance; assert.equal(saved.source, 'index'); assert.equal(saved.amount, '18446744073709551615'); assert.ok(saved.observed_at);
    const unknown = (await ok(`/api/accounts/BLEEP2${'9'.repeat(40)}`)); assert.equal(unknown.data.balance, null, 'unknown must not become zero'); assert.equal(unknown.meta.node.reachable, false);
    chain.down = false; fresh();
  });
  test('pages without gaps or repeats, both ways', async () => {
    for (const order of ['desc', 'asc']) {
      const seen = []; let next = '';
      do { const r = await ok(`/api/transactions?limit=2&order=${order}${next && `&cursor=${next}`}`); seen.push(...r.data.map((t) => t.hash)); next = r.next; } while (next);
      const all = chain.blocks.flatMap((b) => b.transactions.map((t) => t.hash)); assert.deepEqual(seen, order === 'asc' ? all : all.reverse());
    }
    assert.ok((await ok('/api/blocks?filled=1')).data.every((b) => b.tx_count > 0));
    assert.ok((await ok(`/api/accounts/${A}/transactions?direction=in`)).data.every((t) => t.receiver === A));
    assert.equal((await ok(`/api/blocks?proposer=${PROPOSER.slice(0, 16)}&limit=1`)).data.length, 1);
    assert.equal((await ok('/api/transactions?from_block=3&to_block=3')).data.length, 2);
  });
  test('refuses what it doesn’t understand', async () => {
    for (const path of ['/api/blocks?limit=101', '/api/blocks?limit=x', '/api/blocks?cursor=zz', '/api/blocks/-1', '/api/transactions/xyz', '/api/transactions?address=0x', '/api/accounts/BLEEP2zz', "/api/accounts/BLEEP2' OR 1=1", '/api/interchain?status=done', '/api/validators?sort=x', '/api/search?q=hello', '/api/search', '/api/stats?x=1']) assert.equal((await get(path)).status, 400, path);
    for (const path of ['/api/blocks/999999', `/api/transactions/${'0'.repeat(64)}`, '/api/nope', `/api/interchain/${'0'.repeat(64)}`]) assert.equal((await get(path)).status, 404, path);
  });
  test('the API cannot write', async () => { await assert.rejects(reader.run("DELETE FROM blocks"), /read.?only/i); });
  test('search finds each kind of thing', async () => {
    const t = chain.blocks[3].transactions[0], kinds = async (q) => (await ok(`/api/search?q=${encodeURIComponent(q)}`)).data.map((x) => x.type);
    assert.deepEqual(await kinds('3'), ['block']); assert.deepEqual(await kinds(chain.blocks[3].hash), ['block']); assert.deepEqual(await kinds(t.hash.toUpperCase()), ['transaction']);
    assert.deepEqual(await kinds(A), ['address']); assert.deepEqual(await kinds(CONTRACT), ['contract']); assert.deepEqual(await kinds('f'.repeat(64)), []);
    assert.equal((await ok(`/api/search?q=${'ab'.repeat(32)}`)).data[0].waiting, true);
  });

  /* Sepolia and interchain */
  const id = (n) => sha('intent', n), intent = (n, over = {}) => ({ intent_id: id(n), source_chain: 'bleep', dest_chain: 'ethereum', source_amount: '500', min_dest_amount: '900', sender_address: A, recipient_address: TO, created_at: 1500, expires_at: 9999, nonce: n, ...over });
  const watch = () => createSepoliaIndexer({ db, eth, log: quiet, config })(), join2 = () => createCorrelator({ db, node, eth, log: quiet, config })();
  const msg = async (n) => (await ok(`/api/interchain/${id(n)}`)).data;
  test('won’t follow the wrong chain or an address with no contract', async () => {
    sepolia.chain = 1; await assert.rejects(watch(), /chain 1, not Sepolia/); sepolia.chain = SEPOLIA;
    sepolia.code = '0x'; await assert.rejects(watch(), /no contract/); sepolia.code = '0x60';
  });
  test('follows a delivery from BLEEP to Sepolia without getting ahead of the evidence', async () => {
    chain.intents = [intent(1)]; await join2(); assert.equal((await msg(1)).status, 'submitted');
    chain.states[id(1)] = { status: 'EscrowLocked', detail: { escrow_tx: 'e', locked_at: 1510 } }; await join2(); assert.equal((await msg(1)).status, 'pending');
    chain.intents = []; const tx = sepolia.deliver(98, id(1));
    chain.states[id(1)] = { status: 'ExecutionCompleted', detail: { dest_tx: tx, completed_at: 1600 } };
    await watch(); await join2(); let m = await msg(1); assert.equal(m.status, 'confirmed'); assert.equal(m.relay, 'claimed'); assert.equal(m.destination.tx, null, 'too few confirmations to count yet');
    sepolia.head = 120; await watch(); await join2(); m = await msg(1); assert.equal(m.status, 'relayed'); assert.equal(m.destination.tx, tx); assert.equal(m.destination.amount, '1000');
    chain.states[id(1)] = { status: 'ZKProofPending', detail: { proof_submitted_at: 1650 } }; await join2(); m = await msg(1); assert.equal(m.status, 'relayed'); assert.equal(m.verification, 'pending'); assert.equal(m.stages[5].state, 'pending');
    chain.states[id(1)] = { status: 'Settled', detail: { settled_at: 1700 } }; await join2(); await join2(); m = await msg(1); assert.equal(m.status, 'completed'); assert.ok(m.stages.every((s) => s.state === 'done'));
    assert.equal(m.observations.filter((o) => o.state === 'delivered').length, 1);
  });
  test('settled on BLEEP but never seen on Sepolia is not completed', async () => {
    chain.states[id(2)] = { status: 'Settled', detail: { settled_at: 1 } }; chain.intents = [intent(2)]; await join2(); const m = await msg(2);
    assert.equal(m.status, 'verified'); assert.match(m.warning, /no delivery/); assert.equal(m.stages[4].state, 'waiting');
  });
  test('a reverted delivery shows as failed, and a later retry is noticed', async () => {
    chain.intents = [intent(3)]; chain.states[id(3)] = { status: 'ExecutionStarted', detail: { started_at: 1 } }; sepolia.deliver(118, id(3), { ok: false }); sepolia.head = 125; await watch(); await join2();
    assert.equal((await msg(3)).status, 'failed'); assert.equal((await ok('/api/contracts')).data[0].reverted, 1);
    sepolia.deliver(124, id(3)); sepolia.head = 135; await watch(); await join2(); assert.equal((await msg(3)).status, 'relayed');
  });
  test('a delivery that doesn’t match, or comes twice, never completes', async () => {
    chain.intents = [intent(4), intent(5)]; for (const n of [4, 5]) chain.states[id(n)] = { status: 'Settled', detail: {} };
    sepolia.deliver(130, id(4), { amount: 10n }); sepolia.deliver(131, id(5)); sepolia.deliver(132, id(5), { amount: 2000n }); sepolia.head = 145; await watch(); await join2();
    assert.match((await msg(4)).warning, /smaller/); assert.equal((await msg(4)).status, 'relayed'); assert.match((await msg(5)).warning, /more than once/); assert.equal((await msg(5)).status, 'relayed');
  });
  test('a delivery with no message on BLEEP is shown as just that', async () => {
    sepolia.deliver(140, id(6)); sepolia.head = 150; chain.intents = [intent(7, { intent_id: 'not an id' })]; await watch(); await join2(); chain.intents = [];
    const m = await msg(6); assert.equal(m.status, 'relayed'); assert.equal(m.source.state, null); assert.equal(m.source.missing, true); assert.equal(m.stages[0].state, 'waiting');
  });
  test('a node that forgets a message doesn’t turn it into a failure', async () => {
    chain.intents = [intent(8)]; chain.states[id(8)] = { status: 'BidAccepted', detail: {} }; await join2(); chain.intents = []; delete chain.states[id(8)]; await join2();
    const m = await msg(8); assert.equal(m.status, 'pending'); assert.equal(m.source.state, 'BidAccepted'); assert.equal(m.source.missing, true);
  });
  test('recovers from an outage and from a Sepolia reorganisation', async () => {
    sepolia.down = true; await assert.rejects(watch(), (e) => !/127\.0\.0\.1/.test(e.message)); sepolia.down = false;
    const events = async () => (await db.one('SELECT COUNT(*) AS n FROM contract_events')).n, was = await events();
    sepolia.fork = 'x'; sepolia.head = 160; await watch(); assert.equal(await events(), was); sepolia.head = 161; await watch(); assert.equal(await events(), was);
  });
  test('interchain lists filter and page', async () => {
    assert.ok((await ok('/api/interchain?status=completed')).data.every((m) => m.status === 'completed'));
    const seen = []; let next = ''; do { const r = await ok(`/api/interchain?limit=2${next && `&cursor=${next}`}`); seen.push(...r.data.map((m) => m.id)); next = r.next; } while (next);
    assert.equal(seen.length, new Set(seen).size); assert.equal(seen.length, 7);
    assert.equal((await ok(`/api/search?q=${id(1)}`)).data[0].type, 'interchain'); assert.equal((await ok(`/api/contracts/${CONTRACT}`)).data.recent_calls.length > 3, true);
  });

  test('workers record failures, back off, and recover', async () => {
    let fail = true, runs = 0; const stop = supervise(db, 'demo', 5, async () => { runs++; if (fail) throw new Error('boom'); });
    const until = async (check) => { for (let i = 0; i < 400; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timed out'); };
    await until(async () => (await db.state('worker:demo'))?.failures >= 2); fail = false; await until(async () => (await db.state('worker:demo')).failures === 0); await stop(); assert.ok(runs >= 3);
  });
  test('health says when the index has gone quiet', async () => {
    await db.setState('worker:bleep', { ok_at: seconds(), failures: 0, error: null }); fresh(); assert.equal((await get('/api/health')).status, 200);
    await db.setState('worker:bleep', { ok_at: seconds() - 500, failures: 9, error: 'x' });
    fresh(); assert.equal((await get('/api/health')).status, 200, 'the index was written a moment ago');
    await db.run("UPDATE indexer_state SET updated_at = ? WHERE name = 'bleep'", [seconds() - 500]); fresh(); const r = await get('/api/health'); assert.equal(r.status, 503); assert.equal(r.data.status, 'stale');
  });
  test('the live feed sends a message when the index moves', async () => {
    const server = createServer(), close = attachLive(server, { head: api.head }, 20), at = (await listen(server)).replace('http', 'ws'), ws = new WebSocket(`${at}/api/live`), heights = [];
    ws.on('message', (m) => heights.push(JSON.parse(m).height)); const wait = async (n) => { for (let i = 0; i < 300 && heights.length < n; i++) await new Promise((r) => setTimeout(r, 10)); };
    await wait(1); chain.add(); await indexer()(); await wait(2); assert.equal(heights.at(-1), heights[0] + 1);
    const wrong = new WebSocket(`${at}/api/other`); await new Promise((r) => { wrong.on('error', r); }); ws.terminate(); close(); server.close();
  });
  test('the documents describe every route', async () => {
    const spec = await ok('/api/openapi.json'); assert.ok(Object.keys(spec.paths).length >= 17); assert.ok(spec.paths['/api/blocks/{height}'].get.parameters[0].required);
  });
  test('nothing was ever written to the node', () => { assert.deepEqual([...chain.methods], ['GET']); });
});
