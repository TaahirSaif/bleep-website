// GET /api/*: BLEEPscan's public, read-only API. The list in ROUTES is also what /api/docs and /api/openapi.json show.
import { logger } from './log.mjs';
import { seconds } from './db.mjs';
import { STATUSES, stages } from './lifecycle.mjs';
import { EVENTS, METHODS, SEPOLIA } from './sepolia.mjs';

export class ApiError extends Error { constructor(status, code, message) { super(message); Object.assign(this, { status, code }); } }
const bad = (message) => new ApiError(400, 'bad_request', message), missing = (message) => new ApiError(404, 'not_found', message);

export const ADDRESS = /^(BLEEP[12][0-9a-f]{40}|bleep:[\w:.-]{1,120})$/;
const HEX64 = /^[0-9a-fA-F]{64}$/, CONTRACT = /^0x[0-9a-fA-F]{40}$/;
const MAX = 100, STALE_AFTER = 45;

/* query helpers */
const limitOf = (q) => { const t = q.get('limit'); if (t === null) return 25; const n = Number(t); if (!Number.isInteger(n) || n < 1 || n > MAX) throw bad(`limit should be a whole number from 1 to ${MAX}.`); return n; };
const choice = (q, name, allowed, fallback = null) => { const v = q.get(name); if (v === null) return fallback; if (!allowed.includes(v)) throw bad(`${name} should be one of: ${allowed.join(', ')}.`); return v; };
const height = (text, name = 'height') => { if (!/^\d{1,15}$/.test(text ?? '')) throw bad(`${name} should be a whole number.`); return Number(text); };
const cursorOf = (q, pattern) => { const c = q.get('cursor'); if (c === null) return null; const m = c.match(pattern); if (!m) throw bad('That cursor isn’t valid. Use the "next" value from the page before.'); return m.slice(1); };
const page = (rows, limit, key) => { const more = rows.length > limit, data = more ? rows.slice(0, limit) : rows; return { data, next: more ? key(data.at(-1)) : null }; };
const flag = (v) => Boolean(v);

const cursor = { name: 'cursor', about: 'The "next" value from the previous page' }, limit = { name: 'limit', about: `Rows per page, 1 to ${MAX}. Default 25` }, order = { name: 'order', about: 'desc (newest first) or asc', values: ['desc', 'asc'] };

/**
 * db: the index. read(path): a cached GET on the node, or null if there is none.
 */
const log = logger('api');

export function createApi({ db, read, config }) {
  const contract = config.sepolia.contract, watching = Boolean(config.sepolia.rpcUrl && contract);
  // A node can stop answering for a while, for instance during its own snapshots. The index still answers, so nothing here waits long.
  const node = async (path, waitMs = 2500) => {
    if (!read) return null;
    let timer; const late = new Promise((done) => { timer = setTimeout(done, waitMs, null); timer.unref?.(); });
    try { return await Promise.race([read(path).then((r) => (r?.status === 200 ? r.data : null), () => null), late]); } finally { clearTimeout(timer); }
  };
  let health = null, healthAt = 0, asking = null;
  async function nodeHealth() {
    if (!read) return null;
    if (!asking && Date.now() - healthAt > 800) asking = node('/rpc/health', 6000).then((h) => { health = h; healthAt = Date.now(); }).finally(() => { asking = null; });
    if (asking && Date.now() - healthAt > 6000) await Promise.race([asking, new Promise((r) => { setTimeout(r, health || healthAt ? 0 : 1500).unref?.(); })]);
    return Date.now() - healthAt < 6000 ? health : null;
  }
  const tips = new Map(); // short-lived answers shared between visitors
  const shared = (key, ms, make) => { const hit = tips.get(key); if (hit && Date.now() - hit.at < ms) return hit.value; const value = make(); tips.set(key, { at: Date.now(), value }); value.catch(() => tips.delete(key)); return value; };

  /** How far the index has got, and whether to trust it as current. */
  const indexState = () => shared('index', 400, async () => {
    const rows = Object.fromEntries((await db.all('SELECT name, data FROM indexer_state')).map((r) => [r.name, JSON.parse(r.data)])), saved = Number((await db.one("SELECT updated_at FROM indexer_state WHERE name = 'bleep'"))?.updated_at ?? 0);
    const s = rows.bleep, w = rows['worker:bleep'], seen = Math.max(w?.ok_at ?? 0, saved), quiet = seconds() - seen; // a long catch-up saves as it goes, before its first round is done
    const status = !s || s.height < 0 ? 'empty' : w?.kind === 'ChainChanged' ? 'stopped' : quiet > STALE_AFTER ? 'stale' : 'current';
    return { rows, s, w, status, seen: seen || null };
  });
  async function meta() {
    const { s, status, seen } = await indexState(), health = await nodeHealth();
    const behind = s && health ? Math.max(0, health.height - s.height) : null;
    return { chain_id: s?.chain_id ?? null, network: config.label || null, index: { status: status === 'current' && behind > 20 ? 'catching_up' : status, height: s?.height >= 0 ? s.height : null, updated_at: seen, behind }, node: read ? { reachable: Boolean(health), height: health?.height ?? null } : null, time: seconds() };
  }

  /* rows as the API shows them */
  const block = (b) => ({ height: b.height, hash: b.hash, previous_hash: b.previous_hash, tx_count: b.tx_count, epoch: b.epoch, timestamp: b.timestamp, proposer: b.proposer, merkle_root: b.merkle_root, consensus_mode: b.consensus_mode, protocol_version: b.protocol_version, shard_id: b.shard_id });
  const TX = `SELECT t.*, r.status, r.execution_status, r.state_root, r.block_hash, r.observed_at AS receipt_at FROM transactions t LEFT JOIN transaction_receipts r ON r.transaction_hash = t.hash`;
  const tx = (t) => ({
    hash: t.hash, block_height: t.block_height, index: t.tx_index, sender: t.sender, receiver: t.receiver, amount: t.amount, fee: t.fee, nonce: t.nonce, chain_id: t.chain_id, timestamp: t.timestamp,
    id_checked: flag(t.id_checked), indexed_at: t.indexed_at,
    receipt: t.receipt_at ? { status: t.status, execution_status: t.execution_status, block_hash: t.block_hash, state_root: t.state_root, observed_at: t.receipt_at } : null,
  });
  const message = (m) => ({
    id: m.id, status: m.status, source: { chain: m.source_chain, state: m.source_state, reported_at: m.source_seen_at, missing: flag(m.source_missing), detail: m.source_detail && JSON.parse(m.source_detail) },
    destination: { chain: m.destination_chain, state: m.destination_state, tx: m.destination_tx, block: m.destination_block, amount: m.destination_amount, claimed_tx: m.claimed_tx },
    verification: m.verification, relay: m.relay, warning: m.warning, sender: m.sender, recipient: m.recipient, amount: m.amount, minimum_amount: m.minimum_amount, created_at: m.created_at, expires_at: m.expires_at, first_seen_at: m.first_seen_at, updated_at: m.updated_at,
  });
  const event = (e) => ({ tx_hash: e.tx_hash, log_index: e.log_index, contract: e.contract, chain_id: e.chain_id, name: e.name, message_id: e.message_id, block_number: e.block_number, tx_status: e.tx_status, params: JSON.parse(e.params), timestamp: e.timestamp });

  /* lists */
  async function transactions(q, address = null) {
    const n = limitOf(q), asc = choice(q, 'order', ['desc', 'asc'], 'desc') === 'asc', after = cursorOf(q, /^(\d{1,15})\.(\d{1,9})$/);
    const who = address ?? q.get('address'), direction = choice(q, 'direction', ['in', 'out', 'all'], 'all'), where = [], params = [];
    if (who !== null) {
      if (!ADDRESS.test(who)) throw bad('That isn’t a BLEEP address.');
      if (direction === 'all') { where.push('(t.sender = ? OR t.receiver = ?)'); params.push(who, who); } else { where.push(`t.${direction === 'out' ? 'sender' : 'receiver'} = ?`); params.push(who); }
    } else if (direction !== 'all') throw bad('direction needs an address.');
    for (const [name, sign] of [['from_block', '>='], ['to_block', '<=']]) if (q.get(name) !== null) { where.push(`t.block_height ${sign} ?`); params.push(height(q.get(name), name)); }
    if (after) { where.push(`(t.block_height ${asc ? '>' : '<'} ? OR (t.block_height = ? AND t.tx_index ${asc ? '>' : '<'} ?))`); params.push(+after[0], +after[0], +after[1]); }
    const way = asc ? 'ASC' : 'DESC';
    const rows = await db.all(`${TX} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.block_height ${way}, t.tx_index ${way} LIMIT ?`, [...params, n + 1]);
    return page(rows.map(tx), n, (t) => `${t.block_height}.${t.index}`);
  }

  const handlers = {
    async network() {
      const m = await meta(), health = await nodeHealth(), { rows } = await indexState(), sepolia = rows[`sepolia:${contract}`], w = rows['worker:sepolia'];
      return { data: {
        chain_id: m.chain_id, network: m.network, genesis_hash: rows.bleep?.genesis ?? null, index: { ...m.index, started_at: rows.bleep?.started_at ?? null, blocks: rows.bleep?.blocks ?? 0, transactions: rows.bleep?.transactions ?? 0, rewinds: rows.bleep?.rewinds ?? 0, reconciled_at: rows.bleep?.reconciled_at ?? null, missing_blocks: await db.all('SELECT from_height, to_height FROM missing_blocks ORDER BY from_height LIMIT 50'), error: rows['worker:bleep']?.error ?? null },
        node: health ? { reachable: true, status: health.status, height: health.height, peers: health.peers, waiting_transactions: health.pool_pending_count, blocks_per_minute: health.blocks_per_min_5m, tip_age_secs: health.tip_age_secs, version: health.version, degraded_reason: health.degraded_reason ?? null } : { reachable: false },
        sepolia: { watched: watching, chain_id: SEPOLIA, contract: contract || null, status: !watching ? 'not_configured' : !w ? 'starting' : w.error ? 'failing' : 'current', block: sepolia?.block ?? null, head: sepolia?.head ?? null, updated_at: w?.ok_at ?? null, error: w?.error ?? null },
        interchain: { status: rows['worker:interchain'] ? (rows['worker:interchain'].error ? 'failing' : 'current') : 'off', updated_at: rows['worker:interchain']?.ok_at ?? null },
      } };
    },
    async stats() {
      const { s } = await indexState();
      const [recent, day, active, last, messages, newest] = await Promise.all([
        db.all('SELECT height, timestamp FROM blocks WHERE timestamp > 0 ORDER BY height DESC LIMIT 100'), shared('day', 10_000, () => db.one('SELECT COUNT(*) AS n FROM transactions WHERE block_height >= COALESCE((SELECT MIN(height) FROM blocks WHERE timestamp > ?), 0) AND timestamp > ?', [seconds() - 86_400, seconds() - 86_400])),
        db.one('SELECT COUNT(*) AS n, SUM(can_participate) AS voting FROM validators'), db.one('SELECT * FROM network_stats ORDER BY minute DESC LIMIT 1'), db.all('SELECT status, COUNT(*) AS n FROM interchain_messages GROUP BY status'), shared('accounts', 10_000, () => db.one('SELECT COUNT(*) AS n FROM accounts')),
      ]);
      const span = recent.length > 1 ? (recent[0].timestamp - recent.at(-1).timestamp) / (recent[0].height - recent.at(-1).height) : null, by = Object.fromEntries(messages.map((m) => [m.status, m.n]));
      return { data: {
        height: s?.height >= 0 ? s.height : null, blocks: s?.blocks ?? 0, transactions: s?.transactions ?? 0, transactions_24h: day.n, addresses: newest.n, validators: { total: active.n, voting: Number(active.voting ?? 0) }, seconds_per_block: span,
        supply: last && { circulating: last.circulating_supply, burned: last.total_burned, base_fee: last.base_fee, observed_at: last.minute }, interchain: { total: messages.reduce((n, m) => n + m.n, 0), by_status: by },
      } };
    },
    async history(q) { const n = limitOf(q); return { data: (await db.all('SELECT * FROM network_stats ORDER BY minute DESC LIMIT ?', [n])).reverse(), next: null }; },
    async blocks(q) {
      const n = limitOf(q), asc = choice(q, 'order', ['desc', 'asc'], 'desc') === 'asc', after = cursorOf(q, /^(\d{1,15})$/), where = [], params = [];
      if (choice(q, 'filled', ['1', '0'], '0') === '1') where.push('tx_count > 0');
      const proposer = q.get('proposer'); if (proposer !== null) { if (!/^[0-9a-f]{16,128}$/.test(proposer)) throw bad('proposer should be a validator ID or public key.'); where.push(proposer.length === 128 ? 'proposer = ?' : "(proposer >= ? AND proposer < ?)"); params.push(...(proposer.length === 128 ? [proposer] : [proposer, `${proposer}g`])); }
      if (after) { where.push(`height ${asc ? '>' : '<'} ?`); params.push(+after[0]); }
      const rows = await db.all(`SELECT * FROM blocks ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY height ${asc ? 'ASC' : 'DESC'} LIMIT ?`, [...params, n + 1]);
      return page(rows.map(block), n, (b) => String(b.height));
    },
    async block(_, id) {
      const row = HEX64.test(id) ? await db.one('SELECT * FROM blocks WHERE hash = ?', [id.toLowerCase()]) : await db.one('SELECT * FROM blocks WHERE height = ?', [height(id)]);
      if (!row) throw missing('That block isn’t in the index.');
      return { data: { ...block(row), indexed_at: row.indexed_at, transactions: (await db.all(`${TX} WHERE t.block_height = ? ORDER BY t.tx_index`, [row.height])).map(tx) } };
    },
    transactions: (q) => transactions(q),
    async transaction(_, hash) {
      if (!HEX64.test(hash)) throw bad('A transaction ID is 64 characters, using 0 to 9 and a to f.');
      const row = await db.one(`${TX} WHERE t.hash = ?`, [hash.toLowerCase()]);
      if (!row) throw missing('That transaction isn’t in the index.');
      const { s } = await indexState(), b = await db.one('SELECT hash, timestamp FROM blocks WHERE height = ?', [row.block_height]);
      return { data: { ...tx(row), block: { height: row.block_height, hash: b.hash, timestamp: b.timestamp }, confirmations: s.height - row.block_height + 1 } };
    },
    async account(_, address) {
      if (!ADDRESS.test(address)) throw bad('That isn’t a BLEEP address.');
      const path = encodeURIComponent(address);
      const [row, live, pats] = await Promise.all([db.one('SELECT * FROM accounts WHERE address = ?', [address]), node(`/rpc/explorer/address/${path}`), node('/rpc/pat/list')]);
      const tokens = await Promise.all((address.startsWith('BLEEP') ? pats?.tokens ?? [] : []).slice(0, 20).map(async (t) => { const b = await node(`/rpc/pat/balance/${encodeURIComponent(t.symbol)}/${path}`); return b && b.balance !== '0' ? { symbol: t.symbol, name: t.name, decimals: t.decimals, balance: String(b.balance) } : null; }));
      const balance = live ? { amount: String(live.balance), nonce: live.nonce, height: live.block_height, source: 'node', observed_at: seconds() } : row?.balance != null ? { amount: row.balance, nonce: row.nonce, height: row.balance_height, source: 'index', observed_at: row.balance_at } : null;
      return { data: { address, balance, sent: row?.sent ?? 0, received: row?.received ?? 0, first_height: row?.first_height ?? null, last_height: row?.last_height ?? null, tokens: tokens.filter(Boolean) } };
    },
    accountTransactions: (q, address) => transactions(q, address),
    async validators(q) {
      const by = choice(q, 'sort', ['stake', 'blocks', 'joined'], 'stake'), { s } = await indexState();
      const rows = await db.all('SELECT v.*, p.blocks, p.last_height, p.public_key FROM validators v LEFT JOIN proposers p ON p.public_key >= v.id AND p.public_key < v.id || \'g\'');
      const total = rows.reduce((n, v) => n + BigInt(v.stake || 0), 0n), value = { stake: (v) => BigInt(v.stake || 0), blocks: (v) => BigInt(v.blocks || 0), joined: (v) => -BigInt(v.joined_epoch || 0) }[by];
      return { data: rows.sort((a, b) => (value(b) > value(a) ? 1 : value(b) < value(a) ? -1 : 0)).map((v) => ({
        id: v.id, public_key: v.public_key ?? null, stake: v.stake, stake_share: total ? Number(BigInt(v.stake || 0) * 1_000_000n / total) / 1_000_000 : 0, status: v.status, can_participate: flag(v.can_participate), reputation: v.reputation, joined_epoch: v.joined_epoch, total_slashed: v.total_slashed,
        blocks_proposed: v.blocks ?? 0, block_share: s?.blocks ? (v.blocks ?? 0) / s.blocks : 0, last_block: v.last_height ?? null, observed_at: v.observed_at,
      })), next: null, total_stake: String(total) };
    },
    async tokens() {
      const [last, pats] = await Promise.all([db.one('SELECT * FROM network_stats WHERE circulating_supply IS NOT NULL ORDER BY minute DESC LIMIT 1'), node('/rpc/pat/list')]);
      return { data: [
        { symbol: 'BLEEP', name: 'BLEEP', kind: 'native', decimals: 8, maximum_supply: '20000000000000000', circulating_supply: last?.circulating_supply ?? null, total_burned: last?.total_burned ?? null, source: 'node', observed_at: last?.minute ?? null },
        ...(pats?.tokens ?? []).map((t) => ({ symbol: t.symbol, name: t.name, kind: 'pat', decimals: t.decimals, maximum_supply: String(t.supply_cap), circulating_supply: String(t.current_supply), total_burned: String(t.total_burned), burn_rate_bps: t.burn_rate_bps, frozen: t.frozen, owner: t.owner, source: 'node', observed_at: seconds() })),
      ], next: null };
    },
    async interchain(q) {
      const n = limitOf(q), status = choice(q, 'status', STATUSES), asc = choice(q, 'order', ['desc', 'asc'], 'desc') === 'asc', after = cursorOf(q, /^(\d{1,12})\.([0-9a-f]{64})$/), where = [], params = [];
      if (status) { where.push('status = ?'); params.push(status); }
      if (after) { where.push(`(first_seen_at ${asc ? '>' : '<'} ? OR (first_seen_at = ? AND id ${asc ? '>' : '<'} ?))`); params.push(+after[0], +after[0], after[1]); }
      const way = asc ? 'ASC' : 'DESC';
      const rows = await db.all(`SELECT * FROM interchain_messages ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY first_seen_at ${way}, id ${way} LIMIT ?`, [...params, n + 1]);
      return page(rows.map(message), n, (m) => `${m.first_seen_at}.${m.id}`);
    },
    async interchainMessage(_, raw) {
      const id = raw.replace(/^0x/i, '').toLowerCase();
      if (!HEX64.test(id)) throw bad('A message ID is 64 characters, using 0 to 9 and a to f.');
      const row = await db.one('SELECT * FROM interchain_messages WHERE id = ?', [id]);
      if (!row) throw missing('That message isn’t in the index.');
      const seen = await db.all('SELECT * FROM interchain_events WHERE message_id = ? ORDER BY observed_at, happened_at', [id]);
      return { data: { ...message(row), stages: stages(row, seen), observations: seen.map((e) => ({ side: e.side, state: e.state, reference: e.reference || null, detail: e.detail && JSON.parse(e.detail), happened_at: e.happened_at, observed_at: e.observed_at })), events: (await db.all('SELECT * FROM contract_events WHERE message_id = ? ORDER BY block_number', [id])).map(event) } };
    },
    async contracts() {
      const s = contract && await db.state(`sepolia:${contract}`), n = contract && await db.one('SELECT (SELECT COUNT(*) FROM contract_events WHERE contract = ?) AS events, (SELECT COUNT(*) FROM contract_transactions WHERE contract = ?) AS calls, (SELECT COUNT(*) FROM contract_transactions WHERE contract = ? AND status = \'reverted\') AS reverted', [contract, contract, contract]);
      return { data: contract ? [{ name: 'BleepFulfill', about: 'Delivers BLEEP Connect transfers on Sepolia', network: 'Ethereum Sepolia', chain_id: SEPOLIA, address: contract, watched: watching, checked: Boolean(s), indexed_from: s?.from_block ?? null, calls_from: s?.calls_from ?? null, indexed_to: s?.block ?? null, ...n, interface: { events: Object.values(EVENTS), methods: Object.values(METHODS) } }] : [], next: null };
    },
    async contract(q, address) {
      if (!CONTRACT.test(address)) throw bad('A contract address is 0x followed by 40 characters.');
      const [found] = (await handlers.contracts()).data;
      if (found?.address !== address.toLowerCase()) throw missing('BLEEPscan doesn’t follow that contract.');
      const [events, calls] = await Promise.all([db.all('SELECT * FROM contract_events WHERE contract = ? ORDER BY block_number DESC, log_index DESC LIMIT 50', [found.address]), db.all('SELECT * FROM contract_transactions WHERE contract = ? ORDER BY block_number DESC LIMIT 50', [found.address])]);
      return { data: { ...found, recent_events: events.map(event), recent_calls: calls.map((c) => ({ tx_hash: c.tx_hash, block_number: c.block_number, sender: c.sender, method: c.method, message_id: c.message_id, status: c.status, timestamp: c.timestamp })) } };
    },
    async search(q) {
      const text = (q.get('q') ?? '').trim(), hit = (type, id, extra = {}) => ({ type, id, ...extra });
      if (!text || text.length > 200) throw bad('Say what to look for in q.');
      const found = [], number = text.replace(/[,\s]/g, '');
      if (/^\d{1,15}$/.test(number)) { const b = await db.one('SELECT height FROM blocks WHERE height = ?', [Number(number)]); if (b) found.push(hit('block', String(b.height))); }
      else if (ADDRESS.test(text)) found.push(hit('address', text, { seen: Boolean(await db.one('SELECT 1 AS x FROM accounts WHERE address = ?', [text])) }));
      else if (CONTRACT.test(text)) { if (text.toLowerCase() === contract) found.push(hit('contract', contract)); }
      else if (/^(0x)?[0-9a-fA-F]{64}$/.test(text)) {
        const id = text.replace(/^0x/i, '').toLowerCase();
        const [t, b, m, e] = await Promise.all([db.one('SELECT hash FROM transactions WHERE hash = ?', [id]), db.one('SELECT height FROM blocks WHERE hash = ?', [id]), db.one('SELECT id FROM interchain_messages WHERE id = ?', [id]), db.one('SELECT message_id FROM contract_events WHERE tx_hash = ? UNION SELECT message_id FROM contract_transactions WHERE tx_hash = ?', [`0x${id}`, `0x${id}`])]);
        if (t) found.push(hit('transaction', id)); if (b) found.push(hit('block', String(b.height))); if (m) found.push(hit('interchain', id)); if (e?.message_id) found.push(hit('interchain', e.message_id, { via: `0x${id}` })); else if (e) found.push(hit('contract', contract, { via: `0x${id}` }));
        if (!found.length && (await node(`/rpc/tx/status/${id}`))?.status === 'pending') found.push(hit('transaction', id, { waiting: true }));
      } else throw bad('Search for a block number, a 64-character ID, a BLEEP address or a contract address.');
      return { data: found, next: null };
    },
    async health() {
      const m = await meta(), { rows } = await indexState();
      const ok = ['current', 'catching_up'].includes(m.index.status);
      return { status: ok ? 200 : 503, data: { ok, ...m.index, workers: Object.fromEntries(Object.entries(rows).filter(([k]) => k.startsWith('worker:')).map(([k, v]) => [k.slice(7), v])), database: db.dialect } };
    },
  };

  const ROUTES = [
    ['network', 'The chain, how far the index has got, the node, and whether Sepolia is being watched', [], handlers.network],
    ['stats', 'Totals, block time, supply and interchain counts', [], handlers.stats],
    ['stats/history', 'One row a minute: height, waiting transactions, peers, supply', [limit], handlers.history],
    ['blocks', 'Blocks', [limit, cursor, order, { name: 'filled', about: '1 leaves out empty blocks' }, { name: 'proposer', about: 'A validator ID or public key' }], handlers.blocks],
    ['blocks/{height}', 'One block and its transactions. Takes a height or a hash', [], handlers.block],
    ['transactions', 'Transactions', [limit, cursor, order, { name: 'address', about: 'Only this address' }, { name: 'direction', about: 'in, out or all. Needs an address' }, { name: 'from_block', about: 'Lowest height' }, { name: 'to_block', about: 'Highest height' }], handlers.transactions],
    ['transactions/{hash}', 'One transaction, its receipt and its block', [], handlers.transaction],
    ['accounts/{address}', 'A balance read from the node, or the last one indexed if the node is away', [], handlers.account],
    ['accounts/{address}/transactions', 'Everything an address has sent and received', [limit, cursor, order, { name: 'direction', about: 'in, out or all' }], handlers.accountTransactions],
    ['validators', 'Validators, their stake and the blocks they proposed', [{ name: 'sort', about: 'stake, blocks or joined' }], handlers.validators],
    ['tokens', 'BLEEP, and any programmable asset tokens the node lists', [], handlers.tokens],
    ['interchain', 'BLEEP Connect messages', [limit, cursor, order, { name: 'status', about: STATUSES.join(', ') }], handlers.interchain],
    ['interchain/{id}', 'One message: each step, who reported it, and when it was seen', [], handlers.interchainMessage],
    ['contracts', 'The BLEEP Connect contracts being followed', [], handlers.contracts],
    ['contracts/{address}', 'One contract and its latest events and calls', [], handlers.contract],
    ['search', 'Finds blocks, transactions, addresses, messages and contracts', [{ name: 'q', about: 'What to look for', required: true }], handlers.search],
    ['health', 'For monitoring. Answers 503 when the index is empty, stale or stopped', [], handlers.health],
  ].map(([path, about, params, run]) => ({ path, about, params, run, match: new RegExp(`^/api/${path.replace(/\{\w+\}/g, '([^/]+)')}$`) }));

  /** Returns { status, body, type }. Never throws for a bad request. */
  async function handle(pathname, query) {
    if (pathname === '/api/openapi.json') return { status: 200, body: openapi(ROUTES), type: 'application/json' };
    if (/^\/api(\/docs)?\/?$/.test(pathname)) return { status: 200, body: docs(ROUTES), type: 'text/html; charset=utf-8' };
    try {
      for (const r of ROUTES) {
        const m = pathname.match(r.match);
        if (!m) continue;
        const known = new Set(r.params.map((p) => p.name)); for (const name of query.keys()) if (!known.has(name)) throw bad(`There is no "${name}" option here.`);
        const { status = 200, ...result } = await r.run(query, ...m.slice(1));
        return { status, body: { ...result, meta: await meta() }, type: 'application/json' };
      }
      throw missing('There is nothing at that address. The full list is at /api/docs.');
    } catch (e) {
      if (!(e instanceof ApiError)) {
        const early = /relation .* does not exist|no such table/.test(e.message);
        if (!early) log.error('request failed', { path: pathname.slice(0, 200), error: e.message });
        return { status: 503, body: { error: early ? { code: 'not_ready', message: 'The index has not been started yet.' } : { code: 'unavailable', message: 'The index can’t be read right now.' } }, type: 'application/json' };
      }
      return { status: e.status, body: { error: { code: e.code, message: e.message } }, type: 'application/json' };
    }
  }

  /** What the live feed sends when something new has been indexed. */
  async function head() {
    const [{ s }, { index, node: n, chain_id, network }, m, h] = await Promise.all([indexState(), meta(), db.one('SELECT MAX(updated_at) AS at, COUNT(*) AS n FROM interchain_messages'), nodeHealth()]);
    return { type: 'head', chain_id, network, height: index.height, hash: s?.hash ?? null, transactions: s?.transactions ?? 0, interchain: `${m.n}.${m.at ?? 0}`, status: index.status, node: Boolean(n?.reachable), waiting: h?.pool_pending_count ?? null };
  }
  return { handle, head };
}

function openapi(routes) {
  const error = { description: 'What went wrong', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
  return {
    openapi: '3.1.0', info: { title: 'BLEEPscan API', version: '1.0.0', description: 'Read-only. Amounts are strings in units of 0.00000001 BLEEP. Times are unix seconds.' },
    paths: Object.fromEntries(routes.map((r) => [`/api/${r.path}`, { get: {
      summary: r.about, parameters: [...[...r.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } })), ...r.params.map((p) => ({ name: p.name, in: 'query', required: Boolean(p.required), description: p.about, schema: { type: 'string', ...(p.values && { enum: p.values }) } }))],
      responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Answer' } } } }, 400: error, 404: error, 429: error },
    } }])),
    components: { schemas: {
      Answer: { type: 'object', required: ['data', 'meta'], properties: { data: {}, next: { type: ['string', 'null'], description: 'Pass as cursor for the next page' }, meta: { type: 'object', description: 'The chain, index status and height, and whether the node answered' } } },
      Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } } } },
    } },
  };
}
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const docs = (routes) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BLEEPscan API</title>
<style>body{max-width:860px;margin:0 auto;padding:48px 20px 90px;font:17px/1.55 system-ui,sans-serif;color:#14121C;background:#F6F4EF}h1{font-size:44px;line-height:1.05;margin:0 0 12px}h2{font:600 17px/1.4 ui-monospace,monospace;margin:0;overflow-wrap:anywhere}section{border-top:1px solid #D9D4C8;padding:20px 0}section p{margin:4px 0}dl{margin:10px 0 0;display:grid;grid-template-columns:120px 1fr;gap:4px 16px;font-size:16px}dt{font-family:ui-monospace,monospace;font-size:14px;padding-top:2px}dd{margin:0}pre{background:#14121C;color:#F6F4EF;padding:18px;border-radius:14px;overflow:auto;font-size:14px}a{color:inherit}</style>
<h1>BLEEPscan API</h1><p>Everything BLEEPscan shows, as JSON. It only reads. There are no keys, and each visitor gets a limited number of requests a minute.</p>
<p>Amounts are strings, in units of 0.00000001 BLEEP. Times are unix seconds. Lists give a <code>next</code> value when there is more. Pass it back as <code>cursor</code>. Machine-readable version: <a href="/api/openapi.json">openapi.json</a>.</p>
<pre>{ "data": …, "next": "12345", "meta": { "chain_id": …, "index": { "status": "current", "height": …, "behind": 0 }, "node": { "reachable": true } } }
{ "error": { "code": "not_found", "message": "…" } }</pre>
<p>The index status is <code>current</code>, <code>catching_up</code>, <code>stale</code> (nothing new for ${STALE_AFTER} seconds), <code>stopped</code> (the chain was replaced) or <code>empty</code>. For live updates, open a WebSocket to <code>/api/live</code>. It sends one message whenever the index moves.</p>
${routes.map((r) => `<section><h2>GET ${safe(r.path.startsWith('/') ? r.path : `/api/${r.path}`)}</h2><p>${safe(r.about)}.</p>${r.params.length ? `<dl>${r.params.map((p) => `<dt>${p.name}</dt><dd>${safe(p.about)}</dd>`).join('')}</dl>` : ''}</section>`).join('')}</html>`;
