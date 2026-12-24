import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

if (existsSync('.env') && !process.env.BLEEPSCAN_CHILD) process.loadEnvFile('.env');
const env = process.env;
const number = (name, fallback) => {
  const text = env[name];
  if (text === undefined || text === '') return fallback;
  const n = Number(text);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} should be a whole number, got "${text}"`);
  return n;
};
const contract = (env.BLEEP_CONNECT_CONTRACT || '').trim();
if (contract && !/^0x[0-9a-fA-F]{40}$/.test(contract)) throw new Error('BLEEP_CONNECT_CONTRACT should be 0x followed by 40 characters');
const db = env.BLEEPSCAN_DB || join(resolve(env.BLEEP_DATA_DIR || 'gateway/data'), 'explorer.db');

export const config = {
  nodeUrl: (env.BLEEP_NODE_URL || 'http://127.0.0.1:8545').replace(/\/+$/, ''),
  label: env.BLEEP_NETWORK_LABEL || '',
  db,
  dbRead: env.BLEEPSCAN_DB_READ || db,
  pollMs: number('BLEEPSCAN_POLL_MS', 1000),
  reconcileSecs: number('BLEEPSCAN_RECONCILE_SECS', 60),
  maxRewind: number('BLEEPSCAN_MAX_REWIND', 1000),
  sepolia: {
    rpcUrl: env.SEPOLIA_RPC_URL || '',
    contract: contract.toLowerCase(),
    startBlock: number('SEPOLIA_START_BLOCK', 0),
    confirmations: number('SEPOLIA_CONFIRMATIONS', 6),
    pollMs: number('SEPOLIA_POLL_MS', 12_000),
  },
  api: {
    host: env.HOST || '0.0.0.0',
    port: number('BLEEPSCAN_PORT', 8090),
    trustProxy: /^(1|true|yes|on)$/i.test(env.BLEEP_TRUST_PROXY || ''),
    allowedOrigins: (env.BLEEP_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    readsPerMinute: number('BLEEP_READS_PER_MINUTE', 1200),
  },
};
