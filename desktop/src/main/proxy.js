'use strict';
/**
 * The app://admin protocol handler: the heart of the desktop app's networking.
 *
 *   app://admin/<anything>          → the bundled admin UI (the SAME React build as the web Admin Panel)
 *   app://admin/api/v1/...          → forwarded to the configured Backend over HTTPS
 *   app://admin/uploads/...         → forwarded to the Backend (uploaded images)
 *
 * Why a proxy instead of letting the page call the Backend directly:
 *  - The UI keeps using relative "/api/v1" URLs exactly like on the web: one API client, no desktop fork.
 *  - The session token lives only in the main process. Login responses are intercepted, the token is moved into
 *    OS-encrypted storage, and every forwarded call gets "Authorization: Bearer". The page never sees the token,
 *    and cookies are never used (Set-Cookie is stripped), so there is no cookie/CSRF surface in the desktop app.
 *  - Network failures are turned into a clear 503 NETWORK_ERROR answer (never a fake success) and reported to the
 *    connection monitor, which drives the offline indicator and automatic reconnection.
 *
 * Pure module: Electron's net.fetch, the token store and the paths are injected (tested with Node in test/).
 */
const fs = require('fs');
const path = require('path');
const { APP_HOST } = require('./security');

const BACKEND_PREFIXES = ['/api/', '/uploads/'];
const SESSION_CREATING = new Set(['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/accept-invite']);
const FORWARD_REQUEST_HEADERS = ['accept', 'accept-language', 'content-type', 'x-locale', 'idempotency-key', 'if-none-match', 'if-modified-since', 'x-request-id', 'range'];
const DROP_RESPONSE_HEADERS = new Set(['set-cookie', 'set-cookie2', 'content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'strict-transport-security', 'alt-svc']);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};

/** Content Security Policy for the admin UI: only its own origin (the Backend is reached through the same origin). */
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data:", "connect-src 'self'", "media-src 'self' blob:", "frame-src 'self'", "worker-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'",
].join('; ');

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});
const apiError = (status, code, message) => json(status, { error: { code, message } });

function createAppHandler({ rendererRoot, getServer, tokens, fetchImpl, onNetwork = () => {}, onSession = () => {}, userAgent = 'AOP-Desktop', timeoutMs = 60_000 }) {
  const root = path.resolve(rendererRoot);

  /* ---------------- static files (the bundled React admin) ---------------- */
  async function serveStatic(pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return new Response('Bad request', { status: 400 }); }
    const file = path.resolve(root, `.${path.posix.normalize(`/${rel}`)}`);
    if (file !== root && !file.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 });
    let target = file;
    let stat = null;
    try { stat = await fs.promises.stat(target); } catch { /* missing */ }
    if (!stat || stat.isDirectory()) {
      // client-side routes (/admin/orders, /hy/laboratory…) → index.html; a missing file with an extension → 404
      if (path.extname(rel) && !stat) return new Response('Not found', { status: 404 });
      target = path.join(root, 'index.html');
    }
    const ext = path.extname(target).toLowerCase();
    const body = await fs.promises.readFile(target);
    const headers = { 'content-type': MIME[ext] || 'application/octet-stream', 'x-content-type-options': 'nosniff' };
    if (ext === '.html') { headers['content-security-policy'] = CSP; headers['cache-control'] = 'no-cache'; headers['referrer-policy'] = 'no-referrer'; }
    else if (/\/assets\//.test(target.split(path.sep).join('/'))) headers['cache-control'] = 'public, max-age=31536000, immutable';
    return new Response(body, { status: 200, headers });
  }

  /* ---------------- Backend forwarding ---------------- */
  async function forward(request, url) {
    const server = getServer();
    if (!server) return apiError(503, 'SERVER_NOT_CONFIGURED', 'Սերվերի հասցեն կարգավորված չէ։');
    const target = new URL(url.pathname + url.search, server);
    const method = request.method.toUpperCase();
    const headers = new Headers();
    for (const h of FORWARD_REQUEST_HEADERS) { const v = request.headers.get(h); if (v) headers.set(h, v); }
    headers.set('x-client', 'desktop');
    headers.set('user-agent', userAgent);
    const token = tokens.get();
    if (token) headers.set('authorization', `Bearer ${token}`);
    const body = method === 'GET' || method === 'HEAD' ? undefined : Buffer.from(await request.arrayBuffer());
    const path_ = url.pathname.replace(/\/+$/, '');

    let res;
    try {
      res = await fetchImpl(target.toString(), { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      onNetwork(false, err);
      return apiError(503, 'NETWORK_ERROR', 'Սերվերի հետ կապ չկա։ Գործողությունը չի կատարվել. փորձեք կրկին կապի վերականգնումից հետո։');
    }
    onNetwork(true);

    // Sign-in: move the token out of the response into encrypted storage.
    if (method === 'POST' && SESSION_CREATING.has(path_) && res.ok) {
      const data = await res.json().catch(() => null);
      if (data && typeof data.token === 'string') {
        try { tokens.set(data.token); } catch { return apiError(502, 'BAD_SESSION', 'Սերվերը վերադարձրեց անվավեր սեսիա։'); }
        delete data.token;
        onSession('login');
      }
      return json(res.status, data || {});
    }
    if (method === 'POST' && path_ === '/api/v1/auth/logout') {
      tokens.clear(); onSession('logout');
    } else if (token && res.status === 401 && !SESSION_CREATING.has(path_)) {
      // the server no longer accepts this session (expired / revoked / password changed)
      tokens.clear(); onSession('expired');
    } else if (token && method === 'GET' && path_ === '/api/v1/auth/me' && res.ok) {
      const data = await res.json().catch(() => null);
      if (data && !data.user) { tokens.clear(); onSession('expired'); }
      return json(res.status, data || {});
    }

    const out = new Headers();
    res.headers.forEach((v, k) => { if (!DROP_RESPONSE_HEADERS.has(k.toLowerCase())) out.set(k, v); });
    if (res.status >= 300 && res.status < 400 && res.status !== 304) {
      return apiError(502, 'UNEXPECTED_REDIRECT', 'Սերվերը վերադարձրեց անսպասելի վերահղում։');
    }
    const noBody = method === 'HEAD' || res.status === 204 || res.status === 304;
    return new Response(noBody ? null : res.body, { status: res.status, statusText: res.statusText, headers: out });
  }

  return async function handle(request) {
    let url;
    try { url = new URL(request.url); } catch { return new Response('Bad request', { status: 400 }); }
    if (url.host !== APP_HOST) return new Response('Not found', { status: 404 });
    if (BACKEND_PREFIXES.some((p) => url.pathname.startsWith(p))) return forward(request, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    return serveStatic(url.pathname);
  };
}

module.exports = { createAppHandler, CSP };
