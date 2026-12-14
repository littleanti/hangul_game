// Smoke test: every game (and the launcher) loads in headless Chromium without breaking.
// From the repo root: npm run test:smoke
//
// For each page it checks that
//   - the document answers 200 and shows some text,
//   - no script throws while loading and nothing is logged with console.error,
//   - no file the page (or its service worker) asks for is missing — including the manifest,
//     its icons and the page's icon links, which headless Chromium does not request on its own,
//   - every service worker the page registers finishes installing.
//   - the page asks no outside server for anything except Google Fonts.
// It does not play the games.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './lib/static-server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Games = every numbered folder on disk plus every game the launcher links to, so a folder that lost
// its index.html (or a launcher entry that points nowhere) fails instead of quietly dropping out.
const onDisk = readdirSync(ROOT, { withFileTypes: true })
  .filter(d => d.isDirectory() && /^\d+[a-z.]*\d*_/.test(d.name))
  .map(d => d.name);
const launcherSlugs = [...readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/slug:\s*["']([^"']+)["']/g)].map(m => m[1]);
const games = [...new Set([...onDisk, ...launcherSlugs])].sort((a, b) => parseFloat(a) - parseFloat(b));
const targets = [{ name: 'launcher', path: '' }, ...games.map(g => ({ name: g, path: g + '/' }))];

const IGNORED_MISSES = new Set(['/favicon.ico']);   // browsers ask for it on their own

const server = await serve(ROOT);
const browser = await chromium.launch();
let failures = 0;
if (!launcherSlugs.length) {
  console.log('FAIL launcher\n     no game list found in index.html (expected `slug: "..."` entries)');
  failures++;
}
try {
  for (const target of targets) {
    const problems = [];
    const outside = new Set();
    // A new context per page: its own storage, caches and service workers.
    const context = await browser.newContext({ viewport: { width: 412, height: 800 } });
    // Google Fonts requests are answered with an empty stub: the fonts are not needed here, and a service
    // worker that precaches the font stylesheet can still install. Any other request to an outside server
    // is refused and reported: the games are meant to work offline, so libraries live in the game folder.
    await context.route(url => !url.href.startsWith(server.url), route => {
      const url = new URL(route.request().url());
      if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
        return route.fulfill({
          status: 200,
          headers: { 'access-control-allow-origin': '*' },
          contentType: url.hostname.includes('gstatic') ? 'font/woff2' : 'text/css',
          body: '',
        });
      }
      if (/^https?:$/.test(url.protocol)) outside.add(url.origin + url.pathname);
      return route.abort();
    });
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
    // Several games catch their own start-up failure and only log it, so console.error counts too.
    // "Failed to load resource" lines are left to the server's list of missing files below.
    page.on('console', m => {
      if (m.type() !== 'error' || m.text().startsWith('Failed to load resource')) return;
      problems.push('console error: ' + m.text().split('\n')[0].slice(0, 200));
    });
    const missesBefore = server.misses.length;

    try {
      const res = await page.goto(server.url + target.path, { waitUntil: 'load', timeout: 30000 });
      if (!res || res.status() !== 200) problems.push(`document status ${res ? res.status() : 'none'}`);
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

      const text = await page.evaluate(() => document.body.innerText.trim().length);
      if (!text) problems.push('page shows no text');

      // Manifest, its icons and the page's icon links: fetch them from the page.
      // A missing one lands in the server's list; here only an unreadable manifest is reported.
      const linkProblems = await page.evaluate(async () => {
        const out = [];
        const touch = async url => { try { const r = await fetch(url); await r.arrayBuffer(); } catch { /* reported by the server */ } };
        const links = document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]');
        for (const link of links) {
          if (!link.href.startsWith(location.origin)) continue;   // data: URLs
          if (link.rel !== 'manifest') { await touch(link.href); continue; }
          try {
            const r = await fetch(link.href);
            if (!r.ok) continue;
            const manifest = await r.json();
            for (const icon of manifest.icons || []) await touch(new URL(icon.src, link.href).href);
          } catch (e) {
            out.push('manifest is not valid JSON: ' + new URL(link.href).pathname);
          }
        }
        return out;
      });
      problems.push(...linkProblems);

      // Service workers: wait until each one the page registered is activated (or has failed).
      const sw = await page.evaluate(async () => {
        const pending = window.__swRegistrations || [];
        if (!pending.length) return 'none';
        const states = await Promise.all(pending.map(async p => {
          const worker = await p;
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
        }));
        return states.find(s => s !== 'active') || 'active';
      });
      if (sw !== 'none' && sw !== 'active') problems.push(`service worker: ${sw} (is a precached file missing?)`);

      outside.forEach(u => problems.push('request to an outside server: ' + u));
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
console.log(`\n${failures ? 'FAILED' : 'passed'}: ${targets.length} pages checked, ${failures} with problems`);
process.exit(failures ? 1 : 0);
