// Static file server for tests: serves a folder on 127.0.0.1 and remembers every path it could not find.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * @param {string} rootDir folder to serve
 * @param {number} [port] 0 picks a free port
 * @returns {Promise<{ url: string, port: number, misses: string[], close: () => Promise<void> }>}
 *   `misses` collects the URL path of every request that was refused or not found (400, 403, 404).
 */
export async function serve(rootDir, port = 0) {
  const root = path.resolve(rootDir);
  const misses = [];

  const server = http.createServer(async (req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      misses.push(req.url);
      res.writeHead(400); res.end(); return;
    }
    let file = path.join(root, rel);
    if (file !== root && !file.startsWith(root + path.sep)) { misses.push(rel); res.writeHead(403); res.end(); return; }
    try {
      if ((await stat(file)).isDirectory()) {
        if (!rel.endsWith('/')) { res.writeHead(301, { Location: encodeURI(rel) + '/' }); res.end(); return; }
        file = path.join(file, 'index.html');
      }
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(body);
    } catch {
      misses.push(rel);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const actual = server.address().port;
  return {
    url: `http://127.0.0.1:${actual}/`,
    port: actual,
    misses,
    close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}
