// Bundles the two workers and the QR code writer, with their npm dependencies, into js/.
// Only needed when something in src/lib/ changes.
import { build } from 'esbuild';

for (const name of ['slh.worker', 'wallet.worker']) {
  await build({ entryPoints: [`src/lib/${name}.js`], outfile: `js/${name}.js`, format: 'iife', bundle: true, minify: true, target: 'es2020', legalComments: 'none', logLevel: 'info' });
}
await build({ entryPoints: ['src/lib/qr.js'], outfile: 'js/qr.js', format: 'esm', bundle: true, minify: true, target: 'es2020', legalComments: 'inline', logLevel: 'info' });
