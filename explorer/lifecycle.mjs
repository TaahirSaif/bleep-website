// What an interchain message's status may say, given what has actually been seen on each chain. No I/O.
//
// Two rules matter most. A message is "completed" only when this explorer has seen the delivery succeed on Sepolia itself
// and BLEEP reports the transfer settled. And a proof that is pending is never called verified.

export const SOURCE = ['Created', 'EscrowLocked', 'AuctionOpen', 'BidAccepted', 'ExecutionStarted', 'ExecutionCompleted', 'ZKProofPending', 'ZKProofVerified', 'Settled'];
export const ENDED = ['Failed', 'Expired', 'Refunded'];
export const STATUSES = ['submitted', 'pending', 'confirmed', 'verified', 'relayed', 'completed', 'failed', 'expired', 'refunded'];
const reached = (state, step) => SOURCE.indexOf(state) >= SOURCE.indexOf(step);

/**
 * source: the state BLEEP reports, or null if BLEEP has never reported this message.
 * destination: 'unwatched' | 'unseen' | 'delivered' | 'reverted'. Only what was read from the destination chain.
 * claimed: BLEEP names a destination transaction. That is a claim, not evidence.
 * mismatch: the delivery doesn't match what the message asked for.
 */
export function resolve({ source = null, destination = 'unwatched', claimed = false, mismatch = '' }) {
  const delivered = destination === 'delivered';
  const verification = source === 'ZKProofPending' ? 'pending' : source && reached(source, 'ZKProofVerified') ? 'reported' : 'none';
  const relay = delivered ? 'seen' : destination === 'reverted' ? 'reverted' : claimed || (source && reached(source, 'ExecutionCompleted')) ? 'claimed' : 'none';
  const out = (status, warning = mismatch) => ({ status, verification, relay, warning: warning || null });

  if (delivered && mismatch) return out('relayed');
  if (ENDED.includes(source)) return out(source.toLowerCase(), delivered ? `BLEEP reports this as ${source.toLowerCase()}, but the delivery succeeded on Sepolia.` : mismatch);
  if (delivered) return out(source === 'Settled' ? 'completed' : 'relayed');
  if (destination === 'reverted') return out('failed', 'The delivery was reverted on Sepolia. It may be tried again.');
  if (verification === 'reported') return out('verified', source === 'Settled' && destination === 'unseen' ? 'BLEEP reports this as settled, but no delivery has been seen on Sepolia.' : '');
  if (!source || source === 'Created') return out('submitted');
  return out(relay === 'claimed' ? 'confirmed' : 'pending');
}

/** The journey, step by step. `by` says whose word each step rests on. */
export function stages(m, events) {
  const at = (side, state) => events.find((e) => e.side === side && e.state === state)?.happened_at ?? null;
  const ended = ENDED.includes(m.source_state), source = m.source_state;
  const step = (name, state, at_ = null) => {
    const seen = events.some((e) => e.side === 'source' && e.state === state), done = seen || (!ended && source && reached(source, state));
    return { name, state: done ? 'done' : ended ? 'stopped' : 'waiting', by: done ? 'node' : null, at: at_ ?? at('source', state) };
  };
  const watched = m.destination_state !== 'unwatched';
  const proof = step('Proof accepted by BLEEP', 'ZKProofVerified');
  if (source === 'ZKProofPending') proof.state = 'pending';
  return [
    step('Submitted on BLEEP', 'Created', m.created_at),
    step('Funds locked in escrow', 'EscrowLocked'),
    step('Executor chosen', 'BidAccepted'),
    m.relay === 'seen' || m.relay === 'reverted' ? { name: 'Sent to Sepolia', state: 'done', by: 'sepolia', at: at('destination', m.relay === 'seen' ? 'delivered' : 'reverted'), reference: m.destination_tx }
      : { name: 'Sent to Sepolia', state: m.relay === 'claimed' ? 'claimed' : ended ? 'stopped' : 'waiting', by: m.relay === 'claimed' ? 'node' : null, at: at('source', 'ExecutionCompleted'), reference: m.claimed_tx },
    { name: 'Delivered on Sepolia', state: m.destination_state === 'delivered' ? 'done' : m.destination_state === 'reverted' ? 'failed' : watched ? (ended ? 'stopped' : 'waiting') : 'unknown', by: m.destination_state === 'delivered' || m.destination_state === 'reverted' ? 'sepolia' : null, at: at('destination', m.destination_state), reference: m.destination_tx },
    proof,
    ended ? { name: `${source} on BLEEP`, state: 'failed', by: 'node', at: at('source', source) } : step('Settled on BLEEP', 'Settled'),
  ];
}
