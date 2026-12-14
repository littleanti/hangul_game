// Runs tests/ime-scenarios.mjs against this folder in headless Chromium.
// From the repo root: npm run test:crossword
// (first time: npm install && npx playwright install chromium)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from '../../tests/lib/static-server.mjs';
import runImeScenarios from './ime-scenarios.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const server = await serve(ROOT);
const browser = await chromium.launch();
let ok = false;
try {
  const page = await browser.newPage();
  // Nothing outside the local server is needed; keep the run independent of the network.
  await page.route(url => !url.href.startsWith(server.url), route => route.abort());
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));

  const { results, failed, notes } = await runImeScenarios(page, server.url);

  let total = 0;
  for (const [group, lines] of Object.entries(results)) {
    const ran = lines.filter(l => !l.startsWith('skip'));
    const bad = ran.filter(l => l.startsWith('FAIL'));
    total += ran.length;
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${group}: ${ran.length - bad.length}/${ran.length}`);
    lines.filter(l => l.startsWith('FAIL') || l.startsWith('skip')).forEach(l => console.log('     ' + l));
  }
  notes.forEach(n => console.log('note: ' + n));
  pageErrors.forEach(e => console.log('page error: ' + e));
  console.log(`\n${total - failed.length}/${total} checks passed` + (pageErrors.length ? `, ${pageErrors.length} page error(s)` : ''));
  ok = failed.length === 0 && pageErrors.length === 0 && total > 0;
} finally {
  await browser.close();
  await server.close();
}
process.exit(ok ? 0 : 1);
