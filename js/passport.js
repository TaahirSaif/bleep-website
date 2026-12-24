// What Haven may say about a transaction, and whose word it is. No I/O, so the rules can be tested (test/passport.test.mjs).
//
// Being accepted by a node is not being in a block. Being in a block is not a receipt. And not having heard is not a failure.

export const EXPIRES = 90; // seconds. A node refuses transfers dated more than 30 seconds off, so one it doesn't have by now can't get in later.
export const DEVICE = 'This device', NODE = 'The BLEEP node', INDEX = 'BLEEPscan', HAVEN = 'Checked by Haven';

/**
 * local:   the record made when this device signed it, or null. A watched address never has one.
 * status:  { ok, value, at }  what the node says about the ID: 'pending', 'finalized', 'not_found'. ok is false when it didn't answer.
 * receipt: { ok, value, at }  the node's receipt, or null when it has none.
 * indexed: { ok, value, at }  BLEEPscan's row, or null when it has none.
 * check:   true or false once Haven has hashed the details itself, null if it hasn't.
 */
export function passport({ local = null, status, receipt, indexed, check = null, now }) {
  const r = receipt.value, x = indexed.value, st = status.ok ? status.value : null, items = [];
  const add = (kind, state, title, source, at = null, note = '', reference = null) => items.push({ kind, state, title, source, at, note, reference });
  const age = local ? now - local.timestamp : Infinity, block = r?.block_height ?? x?.block_height ?? null;

  if (local?.signed_at) add('signed', 'observed', 'Signed on this device', DEVICE, local.signed_at);
  if (local?.submitted_at) add('submitted', 'observed', 'Sent to the node', DEVICE, local.submitted_at);

  if (local?.refused) add('accepted', 'failed', 'Refused by the node', NODE, local.refused.at, local.refused.reason);
  else if (local?.accepted_at) add('accepted', 'observed', 'Accepted by the node', NODE, local.accepted_at, 'Accepted means it was queued. It wasn’t in a block yet.');
  else if (st === 'pending') add('accepted', 'observed', 'Waiting in the node', NODE, status.at, 'The node has it, but no block includes it yet.');
  else if (local?.submitted_at) add('accepted', 'unavailable', 'No answer from the node', DEVICE, null, 'The connection failed before the node replied, so it may or may not have arrived.');

  if (r) add('included', 'observed', `Included in block ${r.block_height.toLocaleString('en')}`, NODE, receipt.at, '', { block: r.block_height });
  if (x) add('included', 'observed', `${r ? 'Also found' : 'Found'} in block ${x.block_height.toLocaleString('en')}`, INDEX, indexed.at, '', { block: x.block_height });
  if (!r && !x && !local?.refused) add('included', receipt.ok || indexed.ok ? 'waiting' : 'unavailable', 'In a block', receipt.ok ? NODE : indexed.ok ? INDEX : null, receipt.ok ? receipt.at : indexed.at, receipt.ok || indexed.ok ? '' : 'Neither the node nor BLEEPscan is answering.');

  const ran = r?.execution_status ?? x?.receipt?.execution_status ?? null;
  if (ran) add('receipt', ran === 'success' ? 'observed' : 'failed', ran === 'success' ? 'The receipt reports success' : `The receipt reports: ${ran}`, r ? NODE : INDEX, r ? receipt.at : x.receipt.observed_at);
  else if (block !== null) add('receipt', receipt.ok ? 'waiting' : 'unavailable', 'Receipt', null, null, 'No receipt has been seen, so Haven can’t say how it ran.');

  if (check !== null) add('check', check ? 'observed' : 'failed', check ? 'The details match the ID' : 'The details don’t match the ID', HAVEN, now, check ? 'This browser hashed the sender, receiver, amount, fee and nonce and got the same ID. That shows the details weren’t altered. It doesn’t prove the block.' : 'This browser hashed the details and got a different ID. Don’t rely on them.');

  const disagree = r && x && r.block_height !== x.block_height ? `The node says block ${r.block_height.toLocaleString('en')} and BLEEPscan says block ${x.block_height.toLocaleString('en')}. One of them is out of date, so wait before relying on either.` : null;
  const out = (state, title, text = '') => ({ state, title, text, warning: disagree, block, items });

  if (block !== null) {
    if (ran && ran !== 'success') return out('failed', 'It ran and failed', `The receipt reports: ${ran}.`);
    return ran ? out('final', 'Final') : out('included', 'In a block', 'No receipt has been seen yet.');
  }
  if (local?.refused) return out('refused', 'Refused', 'The node turned it down, so nothing was spent.');
  if (st === 'pending') return out('waiting', 'Waiting for a block', 'The node has it. This page updates by itself.');
  if (st === 'finalized') return out('waiting', 'Just finalised', 'The node says it’s in a block. The receipt should follow in a moment.');
  if (st === null) return out('unknown', 'Can’t tell right now', local ? 'The node isn’t answering. Don’t send it again until you know what happened to this one.' : 'The node isn’t answering.');
  if (!local) return out('unknown', 'Nothing found', 'Neither the node nor BLEEPscan knows a transaction with this ID.');
  if (age < EXPIRES) return out('unknown', 'Not known yet', 'The node hasn’t got it at the moment. Haven keeps checking. Don’t send it again yet.');
  return local.accepted_at ? out('lost', 'Dropped', 'The node accepted it but no longer has it, and no block includes it. Nothing was spent. It’s now too old to be accepted, so it’s safe to send again.')
    : out('lost', 'Never arrived', 'The node doesn’t have it and no block includes it. Nothing was spent. It’s now too old to be accepted, so it’s safe to send again.');
}

/** Still able to move money, so its amount and its nonce stay reserved. */
export const open = (t) => !t.seen && !t.refused && !t.lost_at;
/** A refusal is certain only when the node or gateway said no. Silence and server errors are not a no. */
export const isRefusal = (httpStatus) => httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408;
/** Short label for lists. */
export const label = (t) => (t.refused ? 'Refused' : t.lost_at ? 'Didn’t go through' : t.accepted_at ? 'Waiting for a block' : t.submitted_at ? 'Not confirmed. Checking' : 'Signed, not sent');
