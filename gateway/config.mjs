import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = process.env;
const flag = (value, fallback) => (value === undefined ? fallback : /^(1|true|yes|on)$/i.test(value));
const number = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Expected a positive number, got "${value}"`);
  return n;
};

export const config = {
  host: env.HOST || '0.0.0.0',
  port: number(env.PORT, 8080),
  nodeUrl: (env.BLEEP_NODE_URL || 'http://127.0.0.1:8545').replace(/\/+$/, ''),
  label: env.BLEEP_NETWORK_LABEL || '',
  dataDir: resolve(env.BLEEP_DATA_DIR || 'gateway/data'),
  explorer: flag(env.BLEEPSCAN, true),
  indexer: flag(env.BLEEPSCAN, true) && flag(env.BLEEPSCAN_INDEXER, true),
  serveSite: flag(env.BLEEP_SERVE_SITE, true),
  allowedOrigins: (env.BLEEP_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: flag(env.BLEEP_TRUST_PROXY, false),
  session: {
    id: env.BLEEP_GATEWAY_ID || '',
    password: env.BLEEP_GATEWAY_PASSWORD || '',
    adminDir: env.BLEEP_ADMIN_DIR || '',
    adminSignBin: env.BLEEP_ADMIN_SIGN_BIN || '',
    adminPublicKey: env.BLEEP_GENESIS_ADMIN_PUBKEY || '',
  },
  faucet: {
    keyFile: env.BLEEP_FAUCET_KEY_FILE || '',
    phrase: env.BLEEP_FAUCET_PHRASE || '', // instead of the file, for hosts that pass secrets as variables
    drip: BigInt(Math.round(number(env.BLEEP_FAUCET_DRIP, 10) * 1e8)),
    fee: BigInt(number(env.BLEEP_FAUCET_FEE_MICRO, 1000)),
    cooldownSecs: number(env.BLEEP_FAUCET_COOLDOWN_SECS, 86_400),
    perIp: number(env.BLEEP_FAUCET_PER_IP, 5),
  },
  limits: { readsPerMinute: number(env.BLEEP_READS_PER_MINUTE, 1200), submitsPerMinute: number(env.BLEEP_SUBMITS_PER_MINUTE, 30) },
};
