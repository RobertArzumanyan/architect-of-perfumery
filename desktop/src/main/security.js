'use strict';
/**
 * Pure URL / input policies used by the main process (no Electron imports, unit-tested in test/unit.test.js).
 */

const APP_SCHEME = 'app';
const APP_HOST = 'admin';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

class PolicyError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Validates the Backend address an administrator types in. Returns the origin ("https://host[:port]").
 * HTTPS is mandatory; plain HTTP is accepted only for a Backend on this same computer (development).
 * Credentials, paths, queries and fragments are rejected / stripped so the value is always a bare origin.
 */
function normalizeServerUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new PolicyError('SERVER_REQUIRED', 'Նշեք սերվերի հասցեն։');
  if (raw.length > 300) throw new PolicyError('SERVER_INVALID', 'Սերվերի հասցեն չափազանց երկար է։');
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new PolicyError('SERVER_INVALID', 'Սերվերի հասցեն սխալ է։'); }
  if (u.username || u.password) throw new PolicyError('SERVER_INVALID', 'Հասցեն չպետք է պարունակի օգտանուն կամ գաղտնաբառ։');
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new PolicyError('SERVER_INVALID', 'Թույլատրված է միայն https:// հասցե։');
  if (u.protocol === 'http:' && !LOCAL_HOSTS.has(u.hostname)) {
    throw new PolicyError('SERVER_INSECURE', 'Անվտանգության նկատառումով թույլատրված է միայն https:// կապ (http՝ միայն localhost-ի համար)։');
  }
  return u.origin;
}

/** True for URLs of the bundled admin application itself (app://admin/...). */
function isAppUrl(url) {
  try { const u = new URL(url); return u.protocol === `${APP_SCHEME}:` && u.host === APP_HOST; } catch { return false; }
}

/**
 * Where a link that leaves the app should be opened (system browser) — or null when it must not be opened at all.
 *  - app://admin/<path>      → the same path on the configured website (e.g. "open live site")
 *  - https://…, mailto:, tel: → as is
 *  - everything else (file:, javascript:, custom schemes, http to remote hosts) → blocked
 */
function externalUrlFor(url, server) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (isAppUrl(url)) {
    if (!server) return null;
    return new URL(u.pathname + u.search + u.hash, server).toString();
  }
  if (u.protocol === 'https:' || u.protocol === 'mailto:' || u.protocol === 'tel:') return u.toString();
  if (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname)) return u.toString();
  return null;
}

/** In-app routes the main process may ask the renderer to open (menu, notification clicks). */
function isAllowedRoute(route) {
  return typeof route === 'string' && route.length < 300 && /^\/(admin|desktop)(\/[A-Za-z0-9/_\-?=&.%]*)?$/.test(route);
}

/** Notification payload from the renderer, clamped and validated. */
function sanitizeNotification(p) {
  if (!p || typeof p !== 'object') return null;
  const title = String(p.title || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  if (!title) return null;
  const body = String(p.body || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, 300);
  const route = isAllowedRoute(p.route) ? p.route : null;
  return { title, body, route };
}

module.exports = { APP_SCHEME, APP_HOST, APP_ORIGIN, PolicyError, normalizeServerUrl, isAppUrl, externalUrlFor, isAllowedRoute, sanitizeNotification };
