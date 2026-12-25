// The BLEEP Connect facts both apps render (js/connect.js), checked against the protocol's own
// rules: only Sepolia may call itself live, every other network is coming soon, and the economics
// are the constants in bleep-connect-types.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPABILITIES, CHAINS, ECONOMICS, ENDPOINTS, EXECUTOR_TIERS, FUTURE_CHAINS, MESSAGE_LABELS, ROUTES, TRANSFER_FLOW } from '../js/connect.js';
import { STATUSES } from '../explorer/lifecycle.mjs';

test('only Ethereum Sepolia is live; everything else is coming soon', () => {
  const live = CHAINS.filter((c) => c.status === 'live');
  assert.deepEqual(live.map((c) => c.id), ['ethereum-sepolia']);
  assert.equal(CHAINS.filter((c) => c.status === 'source').length, 1);
  for (const c of CHAINS) {
    assert.ok(['live', 'soon', 'source'].includes(c.status), c.id);
    if (c.status === 'soon') assert.equal(c.statusText, 'Coming soon', c.id);
    assert.ok(c.finality && Number.isInteger(c.decimals), c.id);
  }
  assert.equal(new Set(CHAINS.map((c) => c.id)).size, CHAINS.length, 'chain ids are unique');
  for (const name of FUTURE_CHAINS) assert.ok(!CHAINS.some((c) => c.name === name), `${name} is types-only, not an adapter chain`);
});

test('the adapters the registry builds are all listed', () => {
  // AdapterRegistry::new in bleep-connect-adapters: 8 EVM chains, Bitcoin, Solana, Cosmos, BLEEP.
  const ids = CHAINS.map((c) => c.id);
  for (const id of ['bleep', 'ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'zksync', 'avalanche', 'bsc', 'bitcoin', 'solana', 'cosmos']) assert.ok(ids.includes(id), id);
  assert.ok(ids.includes('polkadot'), 'the shim’s Polkadot adapter is listed too');
});

test('routes, tiers and economics match the crate’s constants', () => {
  assert.deepEqual(ROUTES.map((r) => r.id), ['instant', 'zk', 'fullnode', 'social']);
  assert.deepEqual(EXECUTOR_TIERS.map((t) => t.bond), ['200%', '110%', '50%', '10%']);
  assert.equal(ECONOMICS.auctionSecs, 15);
  assert.equal(ECONOMICS.timeoutSecs, 120);
  assert.equal(ECONOMICS.intentExpirySecs, 300);
  assert.equal(ECONOMICS.feeBps, 10);
  assert.equal(ECONOMICS.slashBps, 3000);
  assert.ok(CAPABILITIES.length >= 10 && CAPABILITIES.every(([t, x]) => t && x));
});

test('labels cover every explorer status, and the flow is the crate’s state machine', () => {
  assert.deepEqual(Object.keys(MESSAGE_LABELS).sort(), [...STATUSES].sort());
  assert.deepEqual(TRANSFER_FLOW, ['Created', 'EscrowLocked', 'AuctionOpen', 'BidAccepted', 'ExecutionStarted', 'ExecutionCompleted', 'ZKProofPending', 'ZKProofVerified', 'Settled']);
  for (const [method, path] of ENDPOINTS) {
    assert.ok(['GET', 'POST'].includes(method));
    assert.ok(path.startsWith('/rpc/connect/'), path);
  }
});
