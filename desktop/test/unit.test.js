'use strict';
/* Unit tests of the desktop main-process modules (run: npm test, Node ≥ 20; no Electron needed). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sec = require('../src/main/security');
const { createTokenStore } = require('../src/main/tokenStore');
const { createAppHandler, CSP } = require('../src/main/proxy');
const { createConnectionMonitor } = require('../src/main/connection');

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd';
const cipher = { isAvailable: () => true, encrypt: (s) => Buffer.from(s, 'utf8').map((b) => b ^ 0x33), decrypt: (b) => Buffer.from(b).map((x) => x ^ 0x33).toString('utf8') };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aopd-'));

/* ---------------- security policies ---------------- */
test('server URL: https required for remote hosts, http only for localhost, bare origin returned', () => {
  assert.equal(sec.normalizeServerUrl('https://architectofperfumery.am/admin?x=1'), 'https://architectofperfumery.am');
  assert.equal(sec.normalizeServerUrl('architectofperfumery.am'), 'https://architectofperfumery.am');
  assert.equal(sec.normalizeServerUrl('http://localhost:4000'), 'http://localhost:4000');
  assert.equal(sec.normalizeServerUrl('http://127.0.0.1:4000/'), 'http://127.0.0.1:4000');
  for (const bad of ['http://architectofperfumery.am', 'ftp://x.am', 'file:///C:/x', 'javascript:alert(1)', 'https://user:pw@x.am', '', ' ']) {
    assert.throws(() => sec.normalizeServerUrl(bad), (e) => /^SERVER_/.test(e.code), bad);
  }
});
test('navigation policy: only app://admin is in-app; external links limited to https/mailto/tel', () => {
  assert.ok(sec.isAppUrl('app://admin/admin/orders'));
  assert.ok(!sec.isAppUrl('app://evil/admin')); assert.ok(!sec.isAppUrl('https://admin/')); assert.ok(!sec.isAppUrl('nonsense'));
  assert.equal(sec.externalUrlFor('app://admin/hy/laboratory?x=1', 'https://site.am'), 'https://site.am/hy/laboratory?x=1');
  assert.equal(sec.externalUrlFor('https://instagram.com/x', 'https://site.am'), 'https://instagram.com/x');
  assert.equal(sec.externalUrlFor('mailto:a@b.am', null), 'mailto:a@b.am');
  for (const bad of ['file:///C:/Windows/system32/calc.exe', 'javascript:alert(1)', 'http://evil.example/', 'ms-settings:privacy', 'smb://host/share']) {
    assert.equal(sec.externalUrlFor(bad, 'https://site.am'), null, bad);
  }
});
test('IPC payload validation: routes and notifications', () => {
  assert.ok(sec.isAllowedRoute('/admin/bookings')); assert.ok(sec.isAllowedRoute('/desktop/login?settings=1'));
  for (const bad of ['https://x', '//evil', '/hy/../admin', 'javascript:x', '/admin/<script>', 5, null]) assert.ok(!sec.isAllowedRoute(bad), String(bad));
  assert.equal(sec.sanitizeNotification({ title: '' }), null);
  const n = sec.sanitizeNotification({ title: 'x'.repeat(500), body: 'a\u0000b', route: 'file:///x' });
  assert.equal(n.title.length, 120); assert.equal(n.body, 'a b'); assert.equal(n.route, null);
});

/* ---------------- token storage ---------------- */
test('token store: encrypted at rest, never plain text; restored after restart; cleared on logout', () => {
  const dir = tmp(); const file = path.join(dir, 'session.bin');
  const a = createTokenStore({ file, crypto: cipher });
  assert.equal(a.get(), null);
  assert.equal(a.set(TOKEN), true);
  assert.ok(!fs.readFileSync(file).toString('latin1').includes(TOKEN), 'plain token on disk');
  const b = createTokenStore({ file, crypto: cipher }); // "app restarted"
  assert.equal(b.get(), TOKEN);
  b.clear(); assert.equal(b.get(), null); assert.ok(!fs.existsSync(file));
  assert.throws(() => a.set('short'), /invalid/);
});
test('token store: without OS encryption the token is kept in memory only (no file)', () => {
  const dir = tmp(); const file = path.join(dir, 'session.bin');
  const s = createTokenStore({ file, crypto: { isAvailable: () => false } });
  assert.equal(s.set(TOKEN), false); assert.equal(s.get(), TOKEN); assert.ok(!fs.existsSync(file));
});

/* ---------------- app:// protocol handler ---------------- */
function setup({ respond, server = 'https://api.example' } = {}) {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'assets'));
  fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><div id=root></div>');
  fs.writeFileSync(path.join(root, 'assets', 'app-abc.js'), 'console.log(1)');
  fs.writeFileSync(path.join(path.dirname(root), 'secret.txt'), 'top secret');
  const calls = []; const events = []; const net = [];
  const tokens = createTokenStore({ file: path.join(root, '..', `s-${Date.now()}-${Math.random()}.bin`), crypto: cipher });
  const handler = createAppHandler({
    rendererRoot: root, getServer: () => server, tokens,
    fetchImpl: async (u, o) => { calls.push({ u, o }); return respond(u, o); },
    onNetwork: (ok) => net.push(ok), onSession: (k) => events.push(k),
  });
  return { handler, calls, events, net, tokens, root };
}
const req = (p, o) => new Request(`app://admin${p}`, o);

test('static: SPA fallback with CSP; assets served; traversal and foreign hosts refused', async () => {
  const { handler } = setup({ respond: () => new Response('{}') });
  const r = await handler(req('/admin/orders'));
  assert.equal(r.status, 200); assert.match(await r.text(), /id=root/);
  assert.equal(r.headers.get('content-security-policy'), CSP);
  assert.match(CSP, /connect-src 'self'/); assert.doesNotMatch(CSP, /unsafe-eval/);
  const js = await handler(req('/assets/app-abc.js'));
  assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8'); assert.match(js.headers.get('cache-control'), /immutable/);
  assert.equal((await handler(req('/assets/missing.js'))).status, 404);
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt']) {
    const t = await handler(req(p)); const body = await t.text();
    assert.ok(!body.includes('top secret'), p);
  }
  assert.equal((await handler(new Request('app://evil/admin'))).status, 404);
  assert.equal((await handler(req('/admin', { method: 'POST', body: 'x' }))).status, 405);
});

test('login: token moved from the response into encrypted storage, never returned to the page; cookies stripped', async () => {
  const { handler, calls, events, tokens } = setup({
    respond: () => new Response(JSON.stringify({ user: { id: 1 }, csrfToken: 'c', token: TOKEN }), { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': 'aop_session=zzz; HttpOnly' } }),
  });
  const r = await handler(req('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'x=1', authorization: 'Bearer forged' }, body: JSON.stringify({ email: 'a@b.c', password: 'p' }) }));
  const body = await r.json();
  assert.equal(body.token, undefined); assert.deepEqual(body.user, { id: 1 });
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(tokens.get(), TOKEN); assert.deepEqual(events, ['login']);
  const sent = calls[0].o.headers;
  assert.equal(calls[0].u, 'https://api.example/api/v1/auth/login');
  assert.equal(sent.get('x-client'), 'desktop'); assert.equal(sent.get('cookie'), null);
  assert.equal(sent.get('authorization'), null, 'page-supplied Authorization must not be forwarded');
});

test('API calls carry the stored bearer token; Set-Cookie removed; 401 clears an expired session', async () => {
  let status = 200;
  const { handler, calls, events, tokens } = setup({ respond: () => new Response('{"ok":1}', { status, headers: { 'content-type': 'application/json', 'set-cookie': 'a=b' } }) });
  tokens.set(TOKEN);
  const r = await handler(req('/api/v1/admin/products?page=2', { headers: { 'x-locale': 'hy', 'idempotency-key': 'k1' } }));
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(calls[0].u, 'https://api.example/api/v1/admin/products?page=2');
  assert.equal(calls[0].o.headers.get('authorization'), `Bearer ${TOKEN}`);
  assert.equal(calls[0].o.headers.get('x-locale'), 'hy'); assert.equal(calls[0].o.headers.get('idempotency-key'), 'k1');
  status = 401;
  await handler(req('/api/v1/admin/products'));
  assert.equal(tokens.get(), null); assert.deepEqual(events, ['expired']);
});

test('uploads (multipart) are forwarded byte-for-byte', async () => {
  const { handler, calls } = setup({ respond: () => new Response('{}', { status: 201, headers: { 'content-type': 'application/json' } }) });
  const fd = new FormData(); fd.append('file', new Blob([Buffer.from([1, 2, 3, 4])], { type: 'image/png' }), 'a.png');
  const original = new Request('app://admin/api/v1/admin/media', { method: 'POST', body: fd });
  const ct = original.headers.get('content-type'); const bytes = Buffer.from(await original.clone().arrayBuffer());
  await handler(original);
  assert.equal(calls[0].o.headers.get('content-type'), ct);
  assert.ok(Buffer.compare(calls[0].o.body, bytes) === 0);
});

test('network failure → honest 503 NETWORK_ERROR (never a fake success) and the monitor is told', async () => {
  const { handler, net } = setup({ respond: () => { throw new TypeError('fetch failed'); } });
  const r = await handler(req('/api/v1/admin/products/5', { method: 'PATCH', body: '{}' }));
  assert.equal(r.status, 503); assert.equal((await r.json()).error.code, 'NETWORK_ERROR'); assert.deepEqual(net, [false]);
});

test('logout clears the token even if the server is unreachable afterwards; no server configured → 503', async () => {
  const s = setup({ respond: () => new Response(null, { status: 204 }) });
  s.tokens.set(TOKEN);
  const r = await s.handler(req('/api/v1/auth/logout', { method: 'POST' }));
  assert.equal(r.status, 204); assert.equal(s.tokens.get(), null); assert.deepEqual(s.events, ['logout']);
  const n = setup({ respond: () => new Response('{}'), server: null });
  assert.equal((await n.handler(req('/api/v1/auth/me'))).status, 503);
});

test('redirects from the API are not followed into foreign origins', async () => {
  const { handler } = setup({ respond: () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }) });
  const r = await handler(req('/api/v1/x'));
  assert.equal(r.status, 502);
});

/* ---------------- connection monitor ---------------- */
test('connection monitor: online / offline / HTML-is-not-the-API / reconnection', async () => {
  let mode = 'ok'; const changes = [];
  const m = createConnectionMonitor({
    getServer: () => 'https://api.example', onChange: (s) => changes.push(s.state),
    fetchImpl: async () => {
      if (mode === 'down') throw new TypeError('fetch failed');
      if (mode === 'html') return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
      if (mode === '500') return new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } });
      return new Response('{"theme":"regular"}', { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal((await m.check()).state, 'online');
  mode = 'down'; assert.equal((await m.check()).state, 'offline');
  mode = 'html'; assert.equal((await m.check()).state, 'offline');
  mode = '500'; assert.equal((await m.check()).state, 'degraded');
  mode = 'ok'; assert.equal((await m.retryNow()).state, 'online');
  m.report(false, new Error('x')); assert.equal(m.get().state, 'offline');
  m.report(true); assert.equal(m.get().state, 'online');
  m.stop();
  assert.deepEqual(changes, ['online', 'offline', 'degraded', 'online', 'offline', 'online']);
});
