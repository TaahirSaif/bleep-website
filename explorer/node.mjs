// Reads from one BLEEP node. There is no way to write through this file, on purpose.
import { createHash } from 'node:crypto';

export class NodeError extends Error { constructor(message, status = 0) { super(message); this.status = status; } }

// Some node fields are bare 64-bit integers, which JSON.parse would round.
export const parse = (text) => JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m) => (/^\d{16,}$/.test(m) ? `"${m}"` : m)));

export function createNode(url, timeout = 15_000) {
  return {
    url,
    async get(path) {
      let response, text;
      try { response = await fetch(url + path, { signal: AbortSignal.timeout(timeout) }); text = await response.text(); }
      catch (e) { throw new NodeError(`node unreachable: ${e.cause?.code || e.name}`); }
      let data;
      try { data = parse(text); } catch { throw new NodeError(`node sent something that isn't JSON for ${path}`, response.status); }
      if (!response.ok) throw new NodeError(data.error || data.status || `node answered ${response.status}`, response.status);
      return data;
    },
  };
}
export const or404 = (promise, fallback = null) => promise.catch((e) => { if (e.status === 404) return fallback; throw e; });

/*
 * The node doesn't say what fee a transaction paid. But a transaction's ID is the hash of its contents, fee included,
 * so a fee is right exactly when it reproduces the ID. That also shows the other fields haven't been altered.
 */
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
const field = (s) => { const b = Buffer.from(s); return Buffer.concat([u64(b.length), b]); };
const GUESS_TO = 20_000;
const seenFees = new Set([1000, 1]);
export function feeOf(tx) {
  if (typeof tx.chain_id !== 'string') return null;
  const head = createHash('sha3-256').update(Buffer.concat([Buffer.from('BLEEP:TRANSACTION:V2\0'), Buffer.from([2, 0]), field(tx.chain_id), field(tx.sender), field(tx.receiver), u64(tx.amount)]));
  const tail = Buffer.concat([u64(tx.timestamp), u64(tx.nonce)]);
  const fits = (fee) => head.copy().update(u64(fee)).update(tail).digest('hex') === tx.hash;
  for (const fee of seenFees) if (fits(fee)) return String(fee);
  for (let fee = 0; fee <= GUESS_TO; fee++) if (fits(fee)) { if (seenFees.size < 200) seenFees.add(fee); return String(fee); }
  return null;
}
export const learnFee = (fee) => { const n = Number(fee); if (Number.isSafeInteger(n) && n > 0 && seenFees.size < 200) seenFees.add(n); };
