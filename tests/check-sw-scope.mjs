// Every game is served from the same origin on GitHub Pages, so Cache Storage is shared between them.
// A service worker that deletes "every cache that is not mine" wipes the other games' offline caches.
// This check fails if a game's service worker deletes caches without limiting itself to its own prefix.
// From the repo root: npm run test:data

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [];
let checked = 0;
for (const dir of readdirSync(ROOT, { withFileTypes: true })) {
  if (!dir.isDirectory() || !/^\d+[a-z.]*\d*_/.test(dir.name)) continue;
  for (const name of ['sw.js', 'service-worker.js']) {
    const file = path.join(ROOT, dir.name, name);
    if (!existsSync(file)) continue;
    checked++;
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');   // ignore comments
    if (code.includes('caches.delete(') && !code.includes('.startsWith(')) bad.push(`${dir.name}/${name}`);
  }
}
bad.forEach(f => console.error(`FAIL ${f}: deletes caches without a name-prefix check (would wipe other games' caches)`));
console.log(`service worker cache scope: ${checked - bad.length}/${checked} ok`);
process.exit(bad.length || !checked ? 1 : 0);
