// Joins what BLEEP says about a BLEEP Connect transfer with what was seen on Sepolia. The rules are in lifecycle.mjs.
import { pool } from './bleep-indexer.mjs';
import { seconds } from './db.mjs';
import { ENDED, resolve } from './lifecycle.mjs';
import { or404 } from './node.mjs';

const GIVE_UP_AFTER = 30 * 86_400;
const TIME = { Created: 'created_at', EscrowLocked: 'locked_at', AuctionOpen: 'opened_at', BidAccepted: 'accepted_at', ExecutionStarted: 'started_at', ExecutionCompleted: 'completed_at', ZKProofPending: 'proof_submitted_at', ZKProofVerified: 'verified_at', Settled: 'settled_at', Failed: 'failed_at', Expired: 'expired_at', Refunded: 'refunded_at' };
const ID = /^[0-9a-f]{64}$/;

export function createCorrelator({ db, node, eth, log, config }) {
  const { contract, confirmations } = config.sepolia, watching = Boolean(eth && contract);
  const note = (t, message_id, side, state, reference = '', detail = null, happened_at = null) => t.insert('interchain_events', { message_id, side, state, reference, detail: detail && JSON.stringify(detail), happened_at, observed_at: seconds() });
  const blank = (id) => ({ id, destination_state: watching ? 'unseen' : 'unwatched', ...pick(resolve({ destination: watching ? 'unseen' : 'unwatched' })), first_seen_at: seconds(), updated_at: seconds() });
  const pick = ({ status, verification, relay, warning }) => ({ status, verification, relay, warning });

  /** The node lists only waiting transfers, so one that starts and ends between two looks can be missed. */
  async function discover() {
    const { intents } = await node.get('/rpc/connect/intents/pending');
    for (const i of intents) {
      const id = String(i.intent_id).toLowerCase();
      if (!ID.test(id)) { log.warn('ignored a message with a bad ID', { id: id.slice(0, 80) }); continue; }
      const row = { ...blank(id), source_chain: i.source_chain, destination_chain: i.dest_chain, sender: i.sender_address, recipient: i.recipient_address, amount: String(i.source_amount), minimum_amount: String(i.min_dest_amount), created_at: i.created_at, expires_at: i.expires_at, source_state: 'Created', source_seen_at: seconds() };
      if (i.dest_chain !== 'ethereum') row.destination_state = 'unwatched';
      const added = await db.insert('interchain_messages', row, `ON CONFLICT (id) DO UPDATE SET ${['source_chain', 'destination_chain', 'sender', 'recipient', 'amount', 'minimum_amount', 'created_at', 'expires_at'].map((k) => `${k} = COALESCE(interchain_messages.${k}, excluded.${k})`).join(', ')}`);
      if (added) await note(db, id, 'source', 'Created', '', null, i.created_at);
    }
    if (!watching) return;
    for (const { message_id } of await db.all('SELECT message_id FROM contract_events e WHERE message_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM interchain_messages m WHERE m.id = e.message_id) UNION SELECT message_id FROM contract_transactions c WHERE message_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM interchain_messages m WHERE m.id = c.message_id)')) {
      await db.insert('interchain_messages', { ...blank(message_id), destination_chain: 'ethereum' }); // seen on Sepolia first. BLEEP's side stays unknown until BLEEP reports it.
    }
  }

  async function update(m) {
    const next = { source_state: m.source_state, source_detail: m.source_detail, source_seen_at: m.source_seen_at, source_missing: m.source_missing, claimed_tx: m.claimed_tx, destination_tx: null, destination_block: null, destination_amount: null };
    const notes = [];
    const report = await or404(node.get(`/rpc/connect/intent/${m.id}`));
    if (report && TIME[report.status]) {
      Object.assign(next, { source_state: report.status, source_detail: JSON.stringify(report.detail ?? {}), source_seen_at: seconds(), source_missing: 0 });
      if (/^0x[0-9a-fA-F]{64}$/.test(report.detail?.dest_tx || '')) next.claimed_tx = report.detail.dest_tx.toLowerCase();
      if (report.status !== m.source_state) notes.push(['source', report.status, '', report.detail, report.detail?.[TIME[report.status]] ?? null]);
    } else if (!report) next.source_missing = 1; // forgotten by the node, perhaps after a restart. That isn't a failure.

    let destination = 'unwatched', mismatch = '';
    if (watching && (m.destination_chain ?? 'ethereum') === 'ethereum') {
      destination = 'unseen';
      const events = await db.all("SELECT * FROM contract_events WHERE message_id = ? AND name = 'IntentFulfilled' ORDER BY block_number, log_index", [m.id]);
      const calls = await db.all('SELECT * FROM contract_transactions WHERE message_id = ? ORDER BY block_number', [m.id]);
      const good = events.find((e) => e.tx_status === 'success');
      if (good) {
        const { recipient, amount } = JSON.parse(good.params);
        destination = 'delivered'; Object.assign(next, { destination_tx: good.tx_hash, destination_block: good.block_number, destination_amount: amount });
        notes.push(['destination', 'delivered', good.tx_hash, { amount, recipient }, good.timestamp]);
        if (m.recipient && m.recipient.toLowerCase() !== recipient.toLowerCase()) mismatch = 'The delivery went to a different address from the one BLEEP recorded.';
        else if (/^\d+$/.test(m.minimum_amount || '') && BigInt(amount) < BigInt(m.minimum_amount)) mismatch = 'The delivery was smaller than the minimum BLEEP recorded.';
        else if (events.filter((e) => e.tx_status === 'success').length > 1) mismatch = 'This message was delivered more than once.';
      }
      for (const c of calls.filter((x) => x.status === 'reverted')) { notes.push(['destination', 'reverted', c.tx_hash, null, c.timestamp]); if (!good) { destination = 'reverted'; Object.assign(next, { destination_tx: c.tx_hash, destination_block: c.block_number }); } }
      if (!good && destination === 'unseen' && next.claimed_tx) { // look the claimed transaction up directly, in case it predates what was scanned
        const r = await eth('eth_getTransactionReceipt', [next.claimed_tx]);
        if (r && r.to?.toLowerCase() !== contract) mismatch = 'The delivery BLEEP names is not a call to the BLEEP Connect contract.';
        else if (r && r.status === '0x0' && Number.parseInt(await eth('eth_blockNumber'), 16) - Number.parseInt(r.blockNumber, 16) >= confirmations) { destination = 'reverted'; Object.assign(next, { destination_tx: next.claimed_tx, destination_block: Number.parseInt(r.blockNumber, 16) }); notes.push(['destination', 'reverted', next.claimed_tx, null, null]); }
      }
    }
    Object.assign(next, { destination_state: destination }, pick(resolve({ source: next.source_state, destination, claimed: Boolean(next.claimed_tx), mismatch })));
    const changed = Object.keys(next).filter((k) => k !== 'source_seen_at' && (next[k] ?? null) !== (m[k] ?? null));
    if (!changed.length && !notes.length) return void await db.run('UPDATE interchain_messages SET source_seen_at = ? WHERE id = ?', [next.source_seen_at, m.id]);
    await db.tx(async (t) => {
      for (const n of notes) await note(t, m.id, ...n);
      await t.run(`UPDATE interchain_messages SET ${Object.keys(next).map((k) => `${k} = ?`).join(', ')}${changed.length ? `, updated_at = ${seconds()}` : ''} WHERE id = ?`, [...Object.values(next).map((v) => v ?? null), m.id]);
    });
    if (next.status !== m.status) log.info('message moved', { id: m.id, from: m.status, to: next.status, source: next.source_state, destination });
  }

  const finished = (m) => m.status === 'completed' || (ENDED.includes(m.source_state) && seconds() - m.updated_at > 86_400);
  return async function tick() {
    await discover();
    const open = (await db.all("SELECT * FROM interchain_messages WHERE status <> 'completed' AND updated_at > ? ORDER BY updated_at LIMIT 500", [seconds() - GIVE_UP_AFTER])).filter((m) => !finished(m));
    await pool(open, 4, update);
    return {};
  };
}
