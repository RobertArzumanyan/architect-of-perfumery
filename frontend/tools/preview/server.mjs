/**
 * PREVIEW server for local QA only (this environment cannot install Vite): serves the esbuild bundle and
 * public/ assets, and proxies /api and /uploads to the real API on :4000 — the same layout as Vite dev / nginx.
 * Usage: node server.mjs [port]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '../..');
const port = Number(process.argv[2] || 5180);
const API = { host: '127.0.0.1', port: 4000 };
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2' };
const send = (res, file) => { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res); };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) {
    const p = http.request({ ...API, path: req.url, method: req.method, headers: { ...req.headers, host: `localhost:${port}` } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.writeHead(502); res.end('API not running'); });
    req.pipe(p); return;
  }
  const candidates = [path.join(here, url.pathname.replace(/^\/dist\//, 'dist/')), path.join(root, 'public', url.pathname)];
  for (const f of candidates) if (url.pathname !== '/' && fs.existsSync(f) && fs.statSync(f).isFile()) return send(res, f);
  // SPA fallback
  const css = fs.existsSync(path.join(here, 'dist/main.css')) ? '<link rel="stylesheet" href="/dist/main.css">' : '';
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html lang="en" data-theme="regular"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Architect of Perfumery</title>${css}</head><body><div id="root"></div><script type="module" src="/dist/main.js"></script></body></html>`);
}).listen(port, () => console.log(`preview on http://localhost:${port}`));
