// Smoke test: every game (and the launcher) loads in headless Chromium without breaking.
// From the repo root: npm run test:smoke
//
// For each page it checks that
//   - the document answers 200 and shows some text,
//   - no script throws while loading,
//   - no file the page (or its service worker) asks for is missing,
//   - a service worker, if the page registers one, finishes installing.
// It does not play the games.

import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './lib/static-server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const games = readdirSync(ROOT)
  .filter(d => /^\d+[a-z.]*\d*_/.test(d) && existsSync(path.join(ROOT, d, 'index.html')))
  .sort((a, b) => parseFloat(a) - parseFloat(b));
const targets = [{ name: 'launcher', path: '' }, ...games.map(g => ({ name: g, path: g + '/' }))];

const IGNORED_MISSES = new Set(['/favicon.ico']);   // browsers ask for it on their own

const server = await serve(ROOT);
const browser = await chromium.launch();
let failures = 0;
try {
  for (const target of targets) {
    const problems = [];
    // A new context per page: its own storage, caches and service workers.
    const context = await browser.newContext({ viewport: { width: 412, height: 800 } });
    // Anything outside the local server (web fonts) is answered with an empty stub, so the run does not
    // depend on the network and a service worker that precaches such a URL can still install.
    await context.route(url => !url.href.startsWith(server.url), route => route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: /\.(woff2?|ttf|otf)(\?|$)/.test(route.request().url()) ? 'font/woff2' : 'text/css',
      body: '',
    }));
    // Remember service worker registrations the page asks for. A registration whose install fails is
    // discarded by the browser, so looking for one afterwards would miss exactly the broken case.
    await context.addInitScript(() => {
      if (!('serviceWorker' in navigator)) return;
      window.__swRegistrations = [];
      const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
      navigator.serviceWorker.register = (...args) => {
        const p = register(...args);
        window.__swRegistrations.push(p.then(reg => reg.installing || reg.waiting || reg.active, err => String(err)));
        return p;
      };
    });
    const page = await context.newPage();
    page.on('pageerror', e => problems.push('script error: ' + String(e).split('\n')[0]));
    const missesBefore = server.misses.length;

    try {
      const res = await page.goto(server.url + target.path, { waitUntil: 'load', timeout: 30000 });
      if (!res || res.status() !== 200) problems.push(`document status ${res ? res.status() : 'none'}`);
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

      const text = await page.evaluate(() => document.body.innerText.trim().length);
      if (!text) problems.push('page shows no text');

      // Service worker: if the page registered one, wait until it is activated (or has failed).
      const sw = await page.evaluate(async () => {
        const pending = window.__swRegistrations || [];
        if (!pending.length) return 'none';
        const worker = await pending[pending.length - 1];
        if (typeof worker === 'string') return 'register failed: ' + worker;
        if (!worker) return 'register returned no worker';
        return new Promise(resolve => {
          const settle = () => {
            if (worker.state === 'activated') resolve('active');
            else if (worker.state === 'redundant') resolve('install failed');
            else return false;
            return true;
          };
          if (settle()) return;
          worker.addEventListener('statechange', settle);
          setTimeout(() => resolve('still ' + worker.state + ' after 20 s'), 20000);
        });
      });
      if (sw !== 'none' && sw !== 'active') problems.push(`service worker: ${sw} (is a precached file missing?)`);

      const misses = server.misses.slice(missesBefore).filter(m => !IGNORED_MISSES.has(m));
      [...new Set(misses)].forEach(m => problems.push('missing file: ' + m));
      console.log(`${problems.length ? 'FAIL' : 'ok  '} ${target.name}${sw === 'active' ? ' (service worker installed)' : ''}`);
    } catch (err) {
      problems.push('could not load: ' + String(err).split('\n')[0]);
      console.log(`FAIL ${target.name}`);
    }
    problems.forEach(p => console.log('     ' + p));
    if (problems.length) failures++;
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`\n${targets.length - failures}/${targets.length} pages passed`);
process.exit(failures ? 1 : 0);
