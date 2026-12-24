// The explorer's tables, on SQLite (one machine) or PostgreSQL (BLEEPSCAN_DB=postgres://...). Same SQL for both.
// Amounts are TEXT, because BLEEP amounts use all 64 bits. Times are unix seconds.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const VERSION = 1;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS blocks (
  height BIGINT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, previous_hash TEXT, tx_count INTEGER NOT NULL, epoch BIGINT,
  timestamp BIGINT NOT NULL, proposer TEXT, merkle_root TEXT, consensus_mode TEXT, protocol_version INTEGER, shard_id BIGINT, indexed_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS blocks_proposer ON blocks (proposer, height);
CREATE TABLE IF NOT EXISTS transactions (
  hash TEXT PRIMARY KEY, block_height BIGINT NOT NULL REFERENCES blocks (height) ON DELETE CASCADE, tx_index INTEGER NOT NULL, chain_id TEXT,
  sender TEXT NOT NULL, receiver TEXT NOT NULL, amount TEXT NOT NULL, fee TEXT, nonce BIGINT, timestamp BIGINT NOT NULL, id_checked INTEGER NOT NULL, indexed_at BIGINT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS transactions_place ON transactions (block_height, tx_index);
CREATE INDEX IF NOT EXISTS transactions_sender ON transactions (sender, block_height, tx_index);
CREATE INDEX IF NOT EXISTS transactions_receiver ON transactions (receiver, block_height, tx_index);
CREATE TABLE IF NOT EXISTS transaction_receipts (
  transaction_hash TEXT PRIMARY KEY REFERENCES transactions (hash) ON DELETE CASCADE, status TEXT, execution_status TEXT, block_height BIGINT, block_hash TEXT, state_root TEXT, observed_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS accounts (
  address TEXT PRIMARY KEY, first_height BIGINT NOT NULL, last_height BIGINT NOT NULL, sent BIGINT NOT NULL, received BIGINT NOT NULL,
  balance TEXT, nonce BIGINT, balance_height BIGINT, balance_at BIGINT);
CREATE TABLE IF NOT EXISTS validators (
  id TEXT PRIMARY KEY, stake TEXT, status TEXT, reputation DOUBLE PRECISION, joined_epoch BIGINT, total_slashed TEXT, can_participate INTEGER, observed_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS proposers (public_key TEXT PRIMARY KEY, blocks BIGINT NOT NULL, last_height BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS network_stats (
  minute BIGINT PRIMARY KEY, height BIGINT, transactions BIGINT, waiting BIGINT, peers BIGINT, blocks_per_minute DOUBLE PRECISION, circulating_supply TEXT, total_burned TEXT, base_fee TEXT);
CREATE TABLE IF NOT EXISTS missing_blocks (from_height BIGINT PRIMARY KEY, to_height BIGINT NOT NULL, found_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS indexer_state (name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS contract_events (
  tx_hash TEXT NOT NULL, log_index INTEGER NOT NULL, chain_id BIGINT NOT NULL, contract TEXT NOT NULL, name TEXT NOT NULL, message_id TEXT,
  block_number BIGINT NOT NULL, block_hash TEXT NOT NULL, tx_status TEXT NOT NULL, params TEXT NOT NULL, timestamp BIGINT, indexed_at BIGINT NOT NULL, PRIMARY KEY (tx_hash, log_index));
CREATE INDEX IF NOT EXISTS contract_events_message ON contract_events (message_id);
CREATE INDEX IF NOT EXISTS contract_events_block ON contract_events (block_number);
CREATE TABLE IF NOT EXISTS contract_transactions (
  tx_hash TEXT PRIMARY KEY, chain_id BIGINT NOT NULL, contract TEXT NOT NULL, block_number BIGINT NOT NULL, sender TEXT, method TEXT, message_id TEXT, status TEXT NOT NULL, timestamp BIGINT, indexed_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS contract_transactions_message ON contract_transactions (message_id);
CREATE INDEX IF NOT EXISTS contract_transactions_block ON contract_transactions (block_number);
CREATE TABLE IF NOT EXISTS interchain_messages (
  id TEXT PRIMARY KEY, source_chain TEXT, destination_chain TEXT, sender TEXT, recipient TEXT, amount TEXT, minimum_amount TEXT, created_at BIGINT, expires_at BIGINT,
  source_state TEXT, source_detail TEXT, source_seen_at BIGINT, source_missing INTEGER NOT NULL DEFAULT 0,
  claimed_tx TEXT, destination_tx TEXT, destination_block BIGINT, destination_amount TEXT, destination_state TEXT NOT NULL,
  status TEXT NOT NULL, verification TEXT NOT NULL, relay TEXT NOT NULL, warning TEXT, first_seen_at BIGINT NOT NULL, updated_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS interchain_messages_seen ON interchain_messages (first_seen_at, id);
CREATE INDEX IF NOT EXISTS interchain_messages_status ON interchain_messages (status, first_seen_at);
CREATE TABLE IF NOT EXISTS interchain_events (
  message_id TEXT NOT NULL, side TEXT NOT NULL, state TEXT NOT NULL, reference TEXT NOT NULL, detail TEXT, happened_at BIGINT, observed_at BIGINT NOT NULL, PRIMARY KEY (message_id, side, state, reference));
`;

export const seconds = () => Math.floor(Date.now() / 1000);
export const isPostgres = (url) => /^postgres(ql)?:\/\//.test(url);

async function openSqlite(file, readOnly) {
  const { DatabaseSync } = await import('node:sqlite');
  if (!readOnly) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const raw = new DatabaseSync(file, { readOnly });
  raw.exec(`PRAGMA busy_timeout = 10000; PRAGMA foreign_keys = ON;${readOnly ? '' : ' PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;'}`);
  const prepared = new Map();
  const statement = (sql) => { let s = prepared.get(sql); if (!s) { if (prepared.size > 300) prepared.clear(); prepared.set(sql, s = raw.prepare(sql)); } return s; };
  const direct = {
    all: async (sql, params = []) => statement(sql).all(...params),
    run: async (sql, params = []) => Number(statement(sql).run(...params).changes),
  };
  // One connection: everything takes turns, so nothing slips into another caller's transaction.
  let tail = Promise.resolve();
  const turn = (fn) => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
  return {
    dialect: 'sqlite', exec: async (sql) => raw.exec(sql), close: () => turn(() => raw.close()),
    all: (sql, params) => turn(() => direct.all(sql, params)), run: (sql, params) => turn(() => direct.run(sql, params)),
    tx: (fn) => turn(async () => {
      raw.exec('BEGIN IMMEDIATE');
      try { const result = await fn(helpers(direct)); raw.exec('COMMIT'); return result; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    }),
  };
}

async function openPostgres(url, readOnly) {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, Number); // BIGINT holds heights, times and counts here, never amounts
  const pool = new pg.Pool({ connectionString: url, max: 10, statement_timeout: 20_000, idle_in_transaction_session_timeout: 60_000, ...(readOnly && { options: '-c default_transaction_read_only=on' }) });
  pool.on('error', () => {}); // a dropped idle connection is replaced on the next query
  const numbered = new Map();
  const text = (sql) => { let t = numbered.get(sql); if (!t) { let i = 0; if (numbered.size > 300) numbered.clear(); numbered.set(sql, t = sql.replace(/\?/g, () => `$${++i}`)); } return t; };
  const on = (client) => ({ all: async (sql, params = []) => (await client.query(text(sql), params)).rows, run: async (sql, params = []) => (await client.query(text(sql), params)).rowCount });
  return {
    dialect: 'postgres', exec: (sql) => pool.query(`SELECT pg_advisory_xact_lock(7402533); ${sql}`), // one at a time, in case two indexers start together
    close: () => pool.end(), ...on(pool),
    async tx(fn) {
      const client = await pool.connect();
      try { await client.query('BEGIN'); const result = await fn(helpers(on(client))); await client.query('COMMIT'); client.release(); return result; }
      catch (e) { await client.query('ROLLBACK').then(() => client.release(), () => client.release(true)); throw e; }
    },
  };
}

const helpers = (db) => Object.assign(db, {
  one: async (sql, params) => (await db.all(sql, params))[0] ?? null,
  insert(table, row, tail = 'ON CONFLICT DO NOTHING') {
    const keys = Object.keys(row);
    return db.run(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) ${tail}`, keys.map((k) => row[k] ?? null));
  },
  upsert(table, row, key) {
    const rest = Object.keys(row).filter((k) => k !== key);
    return db.insert(table, row, `ON CONFLICT (${key}) DO UPDATE SET ${rest.map((k) => `${k} = excluded.${k}`).join(', ')}`);
  },
  async state(name) { const row = await db.one('SELECT data FROM indexer_state WHERE name = ?', [name]); return row && JSON.parse(row.data); },
  setState: (name, data) => db.upsert('indexer_state', { name, data: JSON.stringify(data), updated_at: seconds() }, 'name'),
});

export async function openDb(url, { readOnly = false } = {}) {
  const db = helpers(await (isPostgres(url) ? openPostgres : openSqlite)(url, readOnly));
  if (!readOnly) {
    await db.exec(SCHEMA);
    const made = await db.state('schema');
    if (made && made.version !== VERSION) { await db.close(); throw new Error(`This database uses explorer schema ${made.version}, and this version needs ${VERSION}. Index into a new database.`); }
    if (!made) await db.setState('schema', { version: VERSION });
  }
  return db;
}

export const TABLES = ['interchain_events', 'interchain_messages', 'contract_transactions', 'contract_events', 'missing_blocks', 'network_stats', 'proposers', 'validators', 'accounts', 'transaction_receipts', 'transactions', 'blocks'];
/** Empties the index so it can be rebuilt. Used when a development chain has been started over. */
export const wipe = (db) => db.tx(async (t) => { for (const table of TABLES) await t.run(`DELETE FROM ${table}`); await t.run("DELETE FROM indexer_state WHERE name <> 'schema'"); });
