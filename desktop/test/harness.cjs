/**
 * Test harness: runs the desktop app's REAL main-process networking modules (proxy.js, tokenStore.js,
 * connection.js, security.js) outside Electron, exposing app://admin over http://localhost:PORT so the renderer can
 * be driven by Playwright/Chromium. Electron-only pieces are replaced as follows (and reported as such):
 *   - protocol.handle('app')  → this HTTP server feeds the same Request objects to the same handler;
 *   - safeStorage (DPAPI)     → a reversible test cipher (only to prove the file never holds the plain token);
 *   - preload/IPC             → /__desktop/* endpoints + an SSE stream, wrapped by test/preload-stub.js;
 *   - Notification            → recorded in memory for assertions.
 * A simulated network outage makes every outbound fetch fail, exactly as a lost connection does for net.fetch.
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const { createAppHandler } = require('../src/main/proxy');
const { createTokenStore } = require('../src/main/tokenStore');
const { createConnectionMonitor } = require('../src/main/connection');
const sec = require('../src/main/security');

const PORT = +process.env.PORT || 5199;
const STATE = process.env.STATE_DIR || '/tmp/aop-desktop-state';
fs.mkdirSync(STATE, { recursive: true });
const settingsFile = path.join(STATE, 'settings.json');
let settings = {}; try { settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { /* first run */ }
const saveSettings = () => fs.writeFileSync(settingsFile, JSON.stringify(settings));
const server = () => settings.server || null;

let networkDown = false;
const fetchImpl = (u, o) => (networkDown ? Promise.reject(new TypeError('fetch failed (simulated network loss)')) : fetch(u, o));
const testCipher = {
  isAvailable: () => process.env.NO_SECURE_STORAGE !== '1',
  encrypt: (s) => Buffer.from(Buffer.from(s, 'utf8').map((b) => b ^ 0x5a)).reverse(),
  decrypt: (b) => Buffer.from(Buffer.from(b).reverse().map((x) => x ^ 0x5a)).toString('utf8'),
};
const tokens = createTokenStore({ file: path.join(STATE, 'session.bin'), crypto: testCipher });

const clients = new Set();
const send = (channel, payload) => { for (const res of clients) res.write(`data: ${JSON.stringify({ channel, payload })}\n\n`); };
const notifications = [];
const monitor = createConnectionMonitor({ getServer: server, fetchImpl, onChange: (s) => send('connection', s), onlineEveryMs: 4000, offlineMinMs: 1000, offlineMaxMs: 3000 });
const handler = createAppHandler({
  rendererRoot: path.join(__dirname, '..', 'renderer'), getServer: server, tokens, fetchImpl,
  onNetwork: (ok, err) => monitor.report(ok, err), onSession: (k) => send('session', k), userAgent: 'ArchitectOfPerfumeryAdmin/test',
});

const readBody = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const sendJson = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    /* ---- emulated preload IPC ---- */
    if (url.pathname === '/__desktop/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(': ok\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (url.pathname === '/__desktop/info') return sendJson(res, 200, { version: '1.0.0', platform: 'win32', server: server(), secureStorage: tokens.persistent(), dev: true });
    if (url.pathname === '/__desktop/server' && req.method === 'GET') return sendJson(res, 200, server());
    if (url.pathname === '/__desktop/server' && req.method === 'POST') {
      const { url: u } = JSON.parse((await readBody(req)).toString() || '{}');
      let origin; try { origin = sec.normalizeServerUrl(u); } catch (e) { return sendJson(res, 200, { ok: false, code: e.code, message: e.message }); }
      if (origin !== server()) { tokens.clear(); settings.server = origin; saveSettings(); monitor.serverChanged(); send('session', 'logout'); }
      return sendJson(res, 200, { ok: true, server: origin });
    }
    if (url.pathname === '/__desktop/connection') return sendJson(res, 200, monitor.get());
    if (url.pathname === '/__desktop/retry') return sendJson(res, 200, await monitor.retryNow());
    if (url.pathname === '/__desktop/notify') { const n = sec.sanitizeNotification(JSON.parse((await readBody(req)).toString() || '{}')); if (n) notifications.push(n); return sendJson(res, 200, !!n); }
    /* ---- test controls ---- */
    if (url.pathname === '/__test/network') { networkDown = url.searchParams.get('down') === '1'; if (!networkDown) monitor.retryNow(); else monitor.check(); return sendJson(res, 200, { networkDown }); }
    if (url.pathname === '/__test/emit') { send(url.searchParams.get('channel'), url.searchParams.get('payload')); return sendJson(res, 200, true); }
    if (url.pathname === '/__test/notifications') return sendJson(res, 200, notifications);
    if (url.pathname === '/__test/state') return sendJson(res, 200, { token: tokens.get(), file: fs.existsSync(path.join(STATE, 'session.bin')) ? fs.readFileSync(path.join(STATE, 'session.bin')).toString('latin1') : null });

    /* ---- app://admin ---- */
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const response = await handler(new Request(`app://admin${req.url}`, { method: req.method, headers, body }));
    const out = {};
    response.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(response.status, out);
    if (response.body) { for await (const chunk of response.body) res.write(chunk); }
    res.end();
  } catch (e) {
    console.error(e); if (!res.headersSent) sendJson(res, 500, { error: { code: 'HARNESS', message: e.message } }); else res.end();
  }
}).listen(PORT, () => { monitor.start(); console.log(`desktop harness on http://localhost:${PORT} → ${server()}`); });
