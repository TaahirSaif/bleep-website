// Runs the explorer tests on a real PostgreSQL, started just for this and thrown away afterwards.
//   npm install --no-save embedded-postgres && npm run test:postgres
// Or point TEST_POSTGRES_URL at an empty database of your own.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let url = process.env.TEST_POSTGRES_URL, stop = async () => {};
if (!url) {
  const { default: Postgres } = await import('embedded-postgres').catch(() => { console.error('First run: npm install --no-save embedded-postgres'); process.exit(1); });
  const dir = mkdtempSync(join(tmpdir(), 'pg-')), port = 54_000 + Math.floor(Math.random() * 1000);
  const pg = new Postgres({ databaseDir: dir, user: 'postgres', password: 'test', port, persistent: false, onLog() {}, onError() {} });
  await pg.initialise(); await pg.start(); await pg.createDatabase('explorer');
  url = `postgres://postgres:test@127.0.0.1:${port}/explorer`; stop = async () => { await pg.stop(); rmSync(dir, { recursive: true, force: true }); };
}
const { status } = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', 'test/explorer.test.mjs'], { stdio: 'inherit', env: { ...process.env, TEST_POSTGRES_URL: url } });
await stop();
process.exit(status ?? 1);
