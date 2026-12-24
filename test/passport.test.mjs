// What Haven may and may not claim about a transaction, from section 14 of the wallet requirements.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRefusal, label, open, passport } from '../js/passport.js';

const now = 10_000, says = (value, ok = true) => ({ ok, value, at: now }), silent = says(null, false);
const local = { timestamp: now - 5, signed_at: now - 6, submitted_at: now - 5, accepted_at: now - 4 };
const receipt = { block_height: 7, execution_status: 'success' }, row = { block_height: 7, receipt: { execution_status: 'success', observed_at: 1 } };
const base = { status: says('not_found'), receipt: says(null), indexed: says(null), now };
const item = (p, kind) => p.items.filter((i) => i.kind === kind);

test('accepted by a node is never shown as in a block', () => {
  const p = passport({ ...base, local, status: says('pending') });
  assert.equal(p.state, 'waiting'); assert.equal(p.block, null); assert.equal(item(p, 'accepted')[0].state, 'observed'); assert.equal(item(p, 'included')[0].state, 'waiting');
});
test('a missing receipt is neither success nor failure', () => {
  const p = passport({ ...base, indexed: says({ block_height: 7, receipt: null }) });
  assert.equal(p.state, 'included'); assert.notEqual(p.title, 'Final'); assert.equal(item(p, 'receipt')[0].state, 'waiting');
  assert.equal(item(passport({ ...base, receipt: silent, indexed: says({ block_height: 7, receipt: null }) }), 'receipt')[0].state, 'unavailable');
});
test('someone else’s transaction never claims to have been signed or sent here', () => {
  const p = passport({ ...base, receipt: says(receipt), indexed: says(row) });
  assert.equal(p.state, 'final'); assert.deepEqual([...item(p, 'signed'), ...item(p, 'submitted'), ...item(p, 'accepted')], []);
});
test('no reply is not a failure, and says not to send again', () => {
  const quiet = { ...local, accepted_at: null }, p = passport({ ...base, local: quiet, status: silent, receipt: silent, indexed: silent });
  assert.equal(p.state, 'unknown'); assert.match(p.text, /Don’t send it again/); assert.equal(item(p, 'accepted')[0].state, 'unavailable'); assert.equal(item(p, 'included')[0].state, 'unavailable');
  assert.equal(passport({ ...base, local: quiet }).state, 'unknown', 'too soon to say');
  const old = passport({ ...base, local: { ...quiet, timestamp: now - 200 } }); assert.equal(old.state, 'lost'); assert.equal(old.title, 'Never arrived');
  assert.equal(passport({ ...base, local: { ...quiet, timestamp: now - 200 }, receipt: says(receipt) }).state, 'final', 'evidence of a block always wins');
  assert.equal(passport({ ...base, local: { ...quiet, timestamp: now - 200 }, status: silent }).state, 'unknown', 'silence never becomes lost');
});
test('each fact names its source, and the two sources stay apart', () => {
  const p = passport({ ...base, local, receipt: says(receipt), indexed: says(row), check: true });
  assert.deepEqual(item(p, 'included').map((i) => i.source), ['The BLEEP node', 'BLEEPscan']); assert.ok(p.items.every((i) => i.source));
  assert.equal(item(p, 'check')[0].source, 'Checked by Haven'); assert.match(item(p, 'check')[0].note, /doesn’t prove the block/);
  assert.equal(item(passport({ ...base, receipt: says(receipt) }), 'check').length, 0, 'nothing is called checked unless it was');
});
test('when the node and BLEEPscan disagree, both are shown', () => {
  const p = passport({ ...base, receipt: says(receipt), indexed: says({ ...row, block_height: 9 }) }); assert.match(p.warning, /block 7 .* block 9/);
});
test('a refusal is its own outcome', () => {
  const p = passport({ ...base, local: { ...local, accepted_at: null, refused: { at: now, reason: 'nonce' } } }); assert.equal(p.state, 'refused'); assert.equal(item(p, 'included').length, 0);
});
test('a failed run is not final', () => { assert.equal(passport({ ...base, receipt: says({ block_height: 7, execution_status: 'reverted' }) }).state, 'failed'); });
test('only a clear no counts as a refusal', () => {
  assert.deepEqual([400, 403, 422, 429].map(isRefusal), [true, true, true, true]); assert.deepEqual([0, 408, 500, 502, 503, 504].map(isRefusal), [false, false, false, false, false, false]);
});
test('money stays reserved until the outcome is known', () => {
  assert.equal(open({ submitted_at: 1 }), true); assert.equal(open({ submitted_at: 1, lost_at: 2 }), false); assert.equal(open({ seen: {} }), false); assert.equal(open({ refused: {} }), false);
  assert.match(label({ submitted_at: 1 }), /Not confirmed/);
});
