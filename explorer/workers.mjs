// Runs the indexers. Each one keeps going on its own: a failure is recorded, then tried again after a longer and longer wait.
import { createBleepIndexer } from './bleep-indexer.mjs';
import { seconds } from './db.mjs';
import { createCorrelator } from './interchain.mjs';
import { logger } from './log.mjs';
import { createNode } from './node.mjs';
import { createEth, createSepoliaIndexer } from './sepolia.mjs';

const LONGEST_WAIT = 30_000;

export function supervise(db, name, everyMs, tick) {
  const log = logger(name); let timer, stopped = false, failures = 0, savedAt = 0, running = null;
  const save = (data) => db.setState(`worker:${name}`, data).catch((e) => log.error('could not save status', { error: e.message }));
  async function run() {
    let wait = everyMs;
    try {
      const { note = null } = await tick() ?? {};
      if (failures) log.info('recovered', { after: failures });
      if (failures || seconds() - savedAt >= 5) { failures = 0; savedAt = seconds(); await save({ ok_at: seconds(), failures: 0, error: null, note }); }
    } catch (e) {
      failures++; wait = Math.min(LONGEST_WAIT, everyMs * 2 ** Math.min(failures, 6));
      if (failures === 1 || failures % 10 === 0) log.error('failed', { failures, error: e.message });
      const before = await db.state(`worker:${name}`).catch(() => null);
      await save({ ok_at: before?.ok_at ?? null, failures, error: e.message.slice(0, 300), kind: e.constructor.name });
    }
    if (!stopped) timer = setTimeout(() => { running = run(); }, wait);
  }
  running = run();
  return async () => { stopped = true; clearTimeout(timer); await running; };
}

/** which: any of 'bleep', 'sepolia', 'interchain'. */
export async function startWorkers({ db, config, which = ['bleep', 'sepolia', 'interchain'] }) {
  const node = createNode(config.nodeUrl), log = logger('explorer');
  const eth = config.sepolia.rpcUrl && config.sepolia.contract ? createEth(config.sepolia.rpcUrl) : null;
  const stops = [];
  if (which.includes('bleep')) stops.push(supervise(db, 'bleep', config.pollMs, createBleepIndexer({ db, node, config, log: logger('bleep') })));
  if (which.includes('sepolia')) {
    if (eth) stops.push(supervise(db, 'sepolia', config.sepolia.pollMs, createSepoliaIndexer({ db, eth, config, log: logger('sepolia') })));
    else { log.info('Sepolia is not being watched', { needs: [!config.sepolia.rpcUrl && 'SEPOLIA_RPC_URL', !config.sepolia.contract && 'BLEEP_CONNECT_CONTRACT'].filter(Boolean) }); await db.run("DELETE FROM indexer_state WHERE name = 'worker:sepolia'"); }
  }
  if (which.includes('interchain')) stops.push(supervise(db, 'interchain', Math.max(2000, config.pollMs), createCorrelator({ db, node, eth, config, log: logger('interchain') })));
  return () => Promise.all(stops.map((stop) => stop()));
}
