// Makes the faucet account and a genesis file that funds it.
//   npm run faucet:key -- [balance in BLEEP] [chain id]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newPhrase, walletFromPhrase } from '../src/lib/bleep.js';
import { toUnits } from '../js/units.js';

const [balance = '100000', chain = 'BLEEP-Testnet'] = process.argv.slice(2);
const units = toUnits(balance), dir = 'gateway/data', key = join(dir, 'faucet.phrase'), genesis = join(dir, 'genesis-prefund.json');
if (!units) { console.error(`"${balance}" is not an amount.`); process.exit(1); }
if (existsSync(key)) { console.error(`${key} already exists. Move it away first if you want a new account.`); process.exit(1); }

const phrase = newPhrase(), { address } = walletFromPhrase(phrase);
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(key, `${phrase}\n`, { mode: 0o600, flag: 'wx' });
writeFileSync(genesis, `${JSON.stringify({ chain_id: chain, accounts: [{ address, balance_micro: units.toString() }] }, null, 2)}\n`);
console.log(`Faucet account  ${address}
Secret phrase   ${key}
Genesis file    ${genesis} (${balance} BLEEP on ${chain})

Start the node for the first time with BLEEP_GENESIS_PREFUND_FILE set to that genesis file.`);
