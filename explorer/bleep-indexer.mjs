// Copies the BLEEP chain into the explorer's database, block by block. It only ever reads from the node.
import { seconds } from './db.mjs';
import { feeOf, learnFee, or404 } from './node.mjs';

const PAGE = 100; // the most the node returns at once
const RECHECK = 20;

/** The chain under the index has been replaced. Someone has to decide what to do, so indexing stops. */
export class ChainChanged extends Error {}

export async function pool(items, size, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

export function createBleepIndexer({ db, node, log, config }) {
  let reconciledAt = 0, snapshotAt = 0;
  const blockAt = (id) => or404(node.get(`/rpc/explorer/block/${id}`));
  const storedHash = async (height) => (await db.one('SELECT hash FROM blocks WHERE height = ?', [height]))?.hash;

  /** Adds each block's transactions and receipts. Anything that doesn't add up throws, and the page is tried again. */
  async function complete(blocks) {
    return pool(blocks, 4, async (block) => {
      if (!block.tx_count) return { block, transactions: [] };
      const full = await node.get(`/rpc/explorer/block/${block.hash}`);
      if (full.block.hash !== block.hash || full.transactions.length !== block.tx_count) throw new Error(`block ${block.height} lists ${block.tx_count} transactions but returned ${full.transactions.length}`);
      const transactions = await pool(full.transactions, 4, async (tx) => ({ tx, fee: feeOf(tx), receipt: await or404(node.get(`/rpc/tx/receipt/${tx.hash}`)) }));
      return { block, transactions };
    });
  }

  const receiptRow = (r) => ({ transaction_hash: r.transaction_hash, status: r.status, execution_status: r.execution_status, block_height: r.block_height, block_hash: r.block_hash, state_root: r.state_root, observed_at: seconds() });

  /** Writes blocks and moves the checkpoint in one transaction, so a crash can't leave half of either. Repeats are ignored. */
  async function store(entries, checkpoint = {}) {
    const now = seconds(), touched = new Set();
    const state = await db.tx(async (t) => {
      const s = { ...(await t.state('bleep')) };
      for (const { block: b, transactions } of entries) {
        const added = await t.insert('blocks', { height: b.height, hash: b.hash, previous_hash: b.previous_hash, tx_count: b.tx_count, epoch: b.epoch, timestamp: b.timestamp, proposer: b.proposer, merkle_root: b.merkle_root || null, consensus_mode: b.consensus_mode, protocol_version: b.protocol_version, shard_id: b.shard_id, indexed_at: now });
        if (!added) continue;
        s.blocks++;
        if (b.proposer) await t.insert('proposers', { public_key: b.proposer, blocks: 1, last_height: b.height }, 'ON CONFLICT (public_key) DO UPDATE SET blocks = proposers.blocks + 1, last_height = CASE WHEN excluded.last_height > proposers.last_height THEN excluded.last_height ELSE proposers.last_height END');
        for (const [i, { tx, fee, receipt }] of transactions.entries()) {
          if (!await t.insert('transactions', { hash: tx.hash, block_height: b.height, tx_index: i, chain_id: tx.chain_id, sender: tx.sender, receiver: tx.receiver, amount: String(tx.amount), fee, nonce: tx.nonce, timestamp: tx.timestamp, id_checked: fee === null ? 0 : 1, indexed_at: now })) throw new Error(`transaction ${tx.hash} is already in another block`);
          if (receipt) await t.insert('transaction_receipts', receiptRow(receipt));
          s.transactions++;
          for (const [address, sent, received] of tx.sender === tx.receiver ? [[tx.sender, 1, 1]] : [[tx.sender, 1, 0], [tx.receiver, 0, 1]]) {
            touched.add(address);
            await t.insert('accounts', { address, first_height: b.height, last_height: b.height, sent, received }, `ON CONFLICT (address) DO UPDATE SET sent = accounts.sent + excluded.sent, received = accounts.received + excluded.received,
              first_height = CASE WHEN excluded.first_height < accounts.first_height THEN excluded.first_height ELSE accounts.first_height END, last_height = CASE WHEN excluded.last_height > accounts.last_height THEN excluded.last_height ELSE accounts.last_height END`);
          }
        }
      }
      Object.assign(s, checkpoint);
      await t.setState('bleep', s);
      return s;
    });
    return { state, touched };
  }

  /** Takes back every block above `height`, along with everything counted from it. */
  async function rewind(height, why) {
    await db.tx(async (t) => {
      const s = await t.state('bleep');
      const gone = await t.all('SELECT sender, receiver FROM transactions WHERE block_height > ?', [height]);
      const blocks = await t.all('SELECT proposer, COUNT(*) AS n FROM blocks WHERE height > ? GROUP BY proposer', [height]);
      await t.run('DELETE FROM blocks WHERE height > ?', [height]);
      for (const { proposer, n } of blocks) if (proposer) await t.run('UPDATE proposers SET blocks = blocks - ?, last_height = COALESCE((SELECT MAX(height) FROM blocks WHERE proposer = proposers.public_key), 0) WHERE public_key = ?', [n, proposer]);
      await t.run('DELETE FROM proposers WHERE blocks <= 0');
      for (const address of new Set(gone.flatMap((x) => [x.sender, x.receiver]))) {
        const { sent } = await t.one('SELECT COUNT(*) AS sent FROM transactions WHERE sender = ?', [address]), { received } = await t.one('SELECT COUNT(*) AS received FROM transactions WHERE receiver = ?', [address]);
        if (!sent && !received) await t.run('DELETE FROM accounts WHERE address = ?', [address]);
        else await t.run('UPDATE accounts SET sent = ?, received = ?, last_height = (SELECT MAX(block_height) FROM transactions WHERE sender = ? OR receiver = ?) WHERE address = ?', [sent, received, address, address, address]);
      }
      await t.run('DELETE FROM missing_blocks WHERE to_height > ?', [height]);
      Object.assign(s, { height, hash: (await t.one('SELECT hash FROM blocks WHERE height = ?', [height]))?.hash ?? null, blocks: s.blocks - blocks.reduce((n, b) => n + b.n, 0), transactions: s.transactions - gone.length, rewinds: (s.rewinds || 0) + 1, rewound_at: seconds() });
      await t.setState('bleep', s);
    });
    log.warn('rewound', { to: height, why });
  }

  /** The node disagrees with the index at or below `from`. Goes back to the last block both have. */
  async function reconnect(from, why) {
    for (let back = 0, step = 1; back <= config.maxRewind; back += step, step *= 2) {
      const height = Math.max(0, from - back), ours = await storedHash(height), theirs = ours && (await blockAt(height))?.block.hash;
      if (ours && ours === theirs) {
        if (!back) return; // nothing changed: /rpc/health can give a new height with the hash of the block before it
        if (height > 0) return rewind(height, why);
        break;
      }
      if (height === 0) break;
    }
    throw new ChainChanged(`the node no longer has the chain this index was built from (looked back ${Math.min(from, config.maxRewind)} blocks). If the chain was started over, run: npm run explorer -- reset`);
  }

  async function begin(health) {
    const genesis = await blockAt(0);
    await db.setState('bleep', { chain_id: health.chain_id, genesis: genesis?.block.hash ?? null, height: -1, hash: null, blocks: 0, transactions: 0, rewinds: 0, started_at: seconds() });
    log.info('started', { chain_id: health.chain_id, node_height: health.height });
    return db.state('bleep');
  }

  async function catchUp(state, tip) {
    let changed = false;
    while (state.height < tip) {
      const next = state.height + 1, to = Math.min(next + PAGE - 1, tip);
      const page = (await node.get(`/rpc/explorer/blocks?limit=${PAGE}&before=${to + 1}`)).blocks.filter((b) => b.height >= next && b.height <= to).sort((a, b) => a.height - b.height);
      if (!page.length) { // the node has nothing in this range. Say so; never fill it in.
        await db.tx(async (t) => { await t.insert('missing_blocks', { from_height: next, to_height: to, found_at: seconds() }); await t.setState('bleep', state = { ...(await t.state('bleep')), height: to, hash: null }); });
        log.warn('blocks missing on the node', { from: next, to }); changed = true; continue;
      }
      if (page[0].height > next) { await db.insert('missing_blocks', { from_height: next, to_height: page[0].height - 1, found_at: seconds() }); log.warn('blocks missing on the node', { from: next, to: page[0].height - 1 }); }
      else if (state.hash && page[0].previous_hash !== state.hash) { await reconnect(state.height, `block ${next} doesn't follow the block before it`); return true; }
      const cut = page.findIndex((b, i) => i && (b.height !== page[i - 1].height + 1 || b.previous_hash !== page[i - 1].hash));
      if (cut === 0) throw new Error('unreachable');
      const run = cut > 0 ? page.slice(0, cut) : page, last = run.at(-1);
      const { state: saved, touched } = await store(await complete(run), { height: last.height, hash: last.hash, last_block_at: last.timestamp });
      state = saved; changed = true;
      if (tip - last.height < PAGE) await balances([...touched].slice(0, 50));
      if (last.height % 1000 < PAGE && tip - last.height > PAGE) log.info('catching up', { height: last.height, node_height: tip });
    }
    return changed;
  }

  async function balances(addresses) {
    await pool(addresses, 4, async (address) => {
      const a = await node.get(`/rpc/explorer/address/${encodeURIComponent(address)}`).catch(() => null);
      if (a) await db.run('UPDATE accounts SET balance = ?, nonce = ?, balance_height = ?, balance_at = ? WHERE address = ?', [String(a.balance), a.nonce, a.block_height, seconds(), address]);
    });
  }

  /** Checks stored blocks against the node again, and asks again for whatever was missing before. */
  async function reconcile(state) {
    const heights = new Set(Array.from({ length: RECHECK }, (_, i) => state.height - i)); for (let i = 0; i < 5; i++) heights.add(Math.floor(Math.random() * (state.height + 1)));
    let checked = 0, repaired = 0;
    for (const height of [...heights].filter((h) => h >= 0)) {
      const row = await db.one('SELECT hash, tx_count, (SELECT COUNT(*) FROM transactions WHERE block_height = height) AS rows FROM blocks WHERE height = ?', [height]);
      if (!row) continue;
      if (row.rows !== row.tx_count) throw new Error(`the index holds ${row.rows} transactions for block ${height}, which has ${row.tx_count}`);
      const full = await blockAt(height);
      if (full && full.block.hash !== row.hash) { await reconnect(height, `block ${height} is different on the node`); return { checked, repaired: 1 }; }
      if (full) checked++;
    }
    for (const { hash } of await db.all('SELECT hash FROM transactions WHERE NOT EXISTS (SELECT 1 FROM transaction_receipts r WHERE r.transaction_hash = hash) LIMIT 50')) {
      const receipt = await or404(node.get(`/rpc/tx/receipt/${hash}`));
      if (receipt) { await db.insert('transaction_receipts', receiptRow(receipt)); repaired++; }
    }
    for (const gap of await db.all('SELECT from_height, to_height FROM missing_blocks ORDER BY from_height LIMIT 5')) {
      const to = Math.min(gap.to_height, gap.from_height + PAGE - 1);
      const found = (await node.get(`/rpc/explorer/blocks?limit=${PAGE}&before=${to + 1}`)).blocks.filter((b) => b.height >= gap.from_height && b.height <= to);
      if (found.length !== to - gap.from_height + 1) continue;
      await store(await complete(found));
      await db.tx(async (t) => { await t.run('DELETE FROM missing_blocks WHERE from_height = ?', [gap.from_height]); if (to < gap.to_height) await t.insert('missing_blocks', { from_height: to + 1, to_height: gap.to_height, found_at: seconds() }); });
      repaired += found.length; log.info('filled missing blocks', { from: gap.from_height, to });
    }
    const counted = await db.one('SELECT (SELECT COUNT(*) FROM blocks) AS blocks, (SELECT COUNT(*) FROM transactions) AS transactions'), now = await db.state('bleep');
    if (counted.blocks !== now.blocks || counted.transactions !== now.transactions) { log.error('totals corrected', { stored: { blocks: now.blocks, transactions: now.transactions }, counted }); await db.setState('bleep', { ...now, ...counted }); repaired++; }
    return { checked, repaired };
  }

  async function snapshot(health) {
    const now = seconds();
    const [validators, supply, fee] = await Promise.all([node.get('/rpc/explorer/validators'), node.get('/rpc/economics/supply').catch(() => null), node.get('/rpc/economics/fee').catch(() => null)]);
    if (fee) learnFee(fee.current_base_fee);
    const state = await db.state('bleep');
    await db.tx(async (t) => {
      for (const v of validators.validators) await t.upsert('validators', { id: v.id, stake: String(v.stake), status: v.status, reputation: v.reputation, joined_epoch: v.joined_epoch, total_slashed: String(v.total_slashed), can_participate: v.can_participate ? 1 : 0, observed_at: now }, 'id');
      await t.upsert('network_stats', { minute: now - now % 60, height: health.height, transactions: state.transactions, waiting: health.pool_pending_count, peers: health.peers, blocks_per_minute: health.blocks_per_min_5m, circulating_supply: supply && String(supply.circulating_supply), total_burned: supply && String(supply.total_burned), base_fee: fee && String(fee.current_base_fee) }, 'minute');
    });
  }

  return async function tick() {
    const health = await node.get('/rpc/health');
    let state = await db.state('bleep') ?? await begin(health);
    if (state.chain_id !== health.chain_id) throw new ChainChanged(`this index is for ${state.chain_id}, but the node is on ${health.chain_id}`);
    if (health.height < state.height) { // a node still syncing is fine. A different chain isn't.
      const ours = await storedHash(health.height);
      if (ours && health.tip_hash && ours !== health.tip_hash) await reconnect(health.height, 'the node is on another branch');
      return { behind: false, note: 'the node is behind this index' };
    }
    if (health.height === state.height && state.hash && health.tip_hash && health.tip_hash !== state.hash) await reconnect(state.height, 'the latest block is different on the node');
    await catchUp(await db.state('bleep'), health.height);
    if (seconds() - snapshotAt >= 30) { await snapshot(health); snapshotAt = seconds(); }
    if (seconds() - reconciledAt >= config.reconcileSecs) {
      const result = await reconcile(await db.state('bleep')); reconciledAt = seconds();
      await db.tx(async (t) => t.setState('bleep', { ...(await t.state('bleep')), reconciled_at: reconciledAt, reconciled: result }));
    }
    return {};
  };
}
