// Watches the BLEEP Connect contract on Ethereum Sepolia, through any ordinary JSON-RPC endpoint.
// The interface is BLEEP-v1's crates/bleep-interop/contracts/src/BleepFulfill.sol.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { pool } from './bleep-indexer.mjs';
import { seconds } from './db.mjs';

export const SEPOLIA = 11_155_111;
const hash = (text) => `0x${bytesToHex(keccak_256(utf8ToBytes(text)))}`;
export const EVENTS = { IntentFulfilled: 'IntentFulfilled(bytes32,address,uint256,uint256,uint256)', EmergencyWithdraw: 'EmergencyWithdraw(address,uint256)' };
export const METHODS = { fulfillIntent: 'fulfillIntent(bytes32,address,uint256,uint256)', emergencyWithdraw: 'emergencyWithdraw()' };
export const topic = Object.fromEntries(Object.entries(EVENTS).map(([k, v]) => [k, hash(v)]));
export const selector = Object.fromEntries(Object.entries(METHODS).map(([k, v]) => [k, hash(v).slice(0, 10)]));
const CHAIN_ID_CALL = hash('SEPOLIA_CHAIN_ID()').slice(0, 10);

const hex = (n) => `0x${n.toString(16)}`, int = (h) => Number.parseInt(h, 16);
const word = (data, i) => data.slice(2 + i * 64, 66 + i * 64), uint = (w) => BigInt(`0x${w}`).toString(), addressIn = (w) => `0x${w.slice(-40)}`;

export function decodeEvent(entry) {
  const [kind, a, b] = entry.topics;
  if (kind === topic.IntentFulfilled && a && b && entry.data.length === 194) return { name: 'IntentFulfilled', message_id: a.slice(2), params: { intentId: a, recipient: addressIn(b), amount: uint(word(entry.data, 0)), deadline: uint(word(entry.data, 1)), timestamp: uint(word(entry.data, 2)) } };
  if (kind === topic.EmergencyWithdraw && a && entry.data.length === 66) return { name: 'EmergencyWithdraw', message_id: null, params: { owner: addressIn(a), amount: uint(word(entry.data, 0)) } };
  return null;
}
export function decodeCall(input = '0x') {
  const method = Object.keys(selector).find((k) => input.startsWith(selector[k])) ?? null;
  return { method, message_id: method === 'fulfillIntent' && input.length >= 266 ? input.slice(10, 74).toLowerCase() : null };
}

export function createEth(url, timeout = 20_000) {
  let id = 0;
  return async function rpc(method, params = []) {
    let body;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: AbortSignal.timeout(timeout) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      body = await r.json();
    } catch (e) { throw new Error(`Sepolia RPC: ${e.cause?.code || e.message}`); } // never print the URL, it usually holds an API key
    if (body.error) throw new Error(`Sepolia RPC ${method}: ${String(body.error.message).slice(0, 160)}`);
    return body.result;
  };
}

const LOG_WINDOW = 500, SCAN_WITHIN = 2_000; // eth_getLogs can't show reverted calls, so recent blocks are read in full

export function createSepoliaIndexer({ db, eth, log, config }) {
  const { contract, confirmations, startBlock } = config.sepolia, name = `sepolia:${contract}`;
  let checked = false;

  /** Is this Sepolia, and does this address answer like BLEEP's contract? Otherwise its events mean nothing. */
  async function check() {
    const chain = int(await eth('eth_chainId'));
    if (chain !== SEPOLIA) throw new Error(`SEPOLIA_RPC_URL is for chain ${chain}, not Sepolia (${SEPOLIA})`);
    if ((await eth('eth_getCode', [contract, 'latest'])) === '0x') throw new Error(`there is no contract at ${contract} on Sepolia`);
    const answer = await eth('eth_call', [{ to: contract, data: CHAIN_ID_CALL }, 'latest']).catch(() => '0x');
    if (answer === '0x' || BigInt(answer) !== BigInt(SEPOLIA)) throw new Error(`the contract at ${contract} doesn't answer like BleepFulfill`);
    checked = true;
  }
  const blockNumber = async (n, full = false) => { const b = await eth('eth_getBlockByNumber', [hex(n), full]); if (!b) throw new Error(`Sepolia RPC has no block ${n} yet`); return b; };
  const receipt = async (tx) => { const r = await eth('eth_getTransactionReceipt', [tx]); if (!r) throw new Error(`Sepolia RPC has no receipt for ${tx}`); return r; };

  return async function tick() {
    if (!checked) await check();
    const head = int(await eth('eth_blockNumber')), safe = head - confirmations;
    let state = await db.state(name);
    if (!state) { const start = startBlock || Math.max(0, safe - SCAN_WITHIN); state = { contract, chain_id: SEPOLIA, from_block: start, block: start - 1, hash: null, calls_from: null }; }
    if (state.hash && (await blockNumber(state.block)).hash !== state.hash) { // deeper than the confirmations allow for, so step well back
      const to = Math.max(state.from_block - 1, state.block - 64);
      await db.tx(async (t) => { await t.run('DELETE FROM contract_events WHERE block_number > ?', [to]); await t.run('DELETE FROM contract_transactions WHERE block_number > ?', [to]); await t.setState(name, state = { ...state, block: to, hash: null }); });
      log.warn('Sepolia reorganised', { to });
    }
    while (state.block < safe) {
      const from = state.block + 1, scan = safe - from < SCAN_WITHIN, to = Math.min(safe, from + (scan ? 50 : LOG_WINDOW) - 1), now = seconds();
      const logs = (await eth('eth_getLogs', [{ address: contract, fromBlock: hex(from), toBlock: hex(to), topics: [Object.values(topic)] }])).filter((l) => !l.removed && l.address.toLowerCase() === contract);
      const calls = scan ? (await pool(Array.from({ length: to - from + 1 }, (_, i) => from + i), 5, (n) => blockNumber(n, true))).flatMap((b) => b.transactions.filter((t) => t.to?.toLowerCase() === contract).map((t) => ({ ...t, time: int(b.timestamp) }))) : [];
      const receipts = new Map(await pool([...new Set([...logs.map((l) => l.transactionHash), ...calls.map((c) => c.hash)])], 4, async (tx) => [tx, await receipt(tx)]));
      const times = new Map(await pool([...new Set(logs.map((l) => l.blockNumber))], 4, async (n) => [n, int((await blockNumber(int(n))).timestamp)]));
      const status = (tx) => (receipts.get(tx).status === '0x1' ? 'success' : 'reverted'), end = await blockNumber(to);
      state = { ...state, block: to, hash: end.hash, head, last_block_at: int(end.timestamp), calls_from: state.calls_from ?? (scan ? from : null) };
      await db.tx(async (t) => {
        for (const l of logs) {
          const event = decodeEvent(l);
          if (event) await t.insert('contract_events', { tx_hash: l.transactionHash, log_index: int(l.logIndex), chain_id: SEPOLIA, contract, name: event.name, message_id: event.message_id, block_number: int(l.blockNumber), block_hash: l.blockHash, tx_status: status(l.transactionHash), params: JSON.stringify(event.params), timestamp: times.get(l.blockNumber), indexed_at: now });
        }
        for (const c of calls) await t.insert('contract_transactions', { tx_hash: c.hash, chain_id: SEPOLIA, contract, block_number: int(c.blockNumber), sender: c.from, ...decodeCall(c.input), status: status(c.hash), timestamp: c.time, indexed_at: now });
        await t.setState(name, state);
      });
      if (logs.length || calls.length) log.info('contract activity', { events: logs.length, calls: calls.length, to });
    }
    await db.setState(name, { ...state, head });
    return {};
  };
}
