// Assembles src/pages/*.html + src/layout.mjs into the static pages at the repo root.
// The output is committed, so any static host can serve this repo with no build step.
//   node build.mjs          write pages
//   node build.mjs --check  fail if a committed page is stale, or a local link/anchor/asset is broken
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { page } from './src/layout.mjs';
import { partials } from './src/partials.mjs';

const check = process.argv.includes('--check');
const out = new Map();
for (const file of readdirSync('src/pages').filter((f) => f.endsWith('.html'))) {
  const raw = readFileSync(`src/pages/${file}`, 'utf8');
  const m = raw.match(/^<!--(\{[\s\S]*?\})-->\n/);
  if (!m) throw new Error(`${file}: missing front matter`);
  out.set(file, page({ file, ...JSON.parse(m[1]), body: raw.slice(m[0].length).replace(/\{\{(\w+)\}\}/g, (_, k) => partials[k] ?? `MISSING ${k}`) }));
}

const problems = [];
for (const [file, html] of out) {
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:|#\/)/.test(url)) continue; // "#/..." is a route inside BLEEPscan
    const [path, hash] = url.replace(/^\.?\//, '').split('#');
    const target = path || (/^\.?\//.test(url) ? 'index.html' : file);
    if (!out.has(target) && !existsSync(target)) problems.push(`${file}: missing ${url}`);
    else if (hash && out.has(target) && !out.get(target).includes(`id="${hash}"`)) problems.push(`${file}: no #${hash} in ${target}`);
  }
  if (check && (!existsSync(file) || readFileSync(file, 'utf8') !== html)) problems.push(`${file}: stale, run npm run site`);
  if (!check) writeFileSync(file, html);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${check ? 'checked' : 'wrote'} ${out.size} pages`);
