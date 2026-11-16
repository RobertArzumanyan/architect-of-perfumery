'use strict';
/**
 * Session resolution for web (httpOnly cookie) and mobile (Bearer) clients — ADR-001 §2.
 * Populates req.user, req.session, req.permissions. Never throws for anonymous requests.
 */
const sessions = require('../modules/auth/session.service');
const { E } = require('../utils/errors');

const COOKIE = sessions.COOKIE_NAME;

async function resolveSession(req, _res, next) {
  try {
    let token = null;
    let transport = null;
    const authz = req.get('authorization');
    if (authz && authz.startsWith('Bearer ')) { token = authz.slice(7).trim(); transport = 'bearer'; }
    else if (req.cookies && req.cookies[COOKIE]) { token = req.cookies[COOKIE]; transport = 'cookie'; }
    if (token) {
      const found = await sessions.findActive(token);
      if (found) {
        req.session = found.session;
        req.user = found.user;
        req.permissions = new Set(found.permissions);
        req.authTransport = transport;
      }
    }
    if (!req.permissions) req.permissions = new Set();
    next();
  } catch (err) { next(err); }
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(E.unauthorized());
  next();
}

/** Requires an admin-panel user holding every listed permission (Phase 2 §H). */
function requirePermission(...perms) {
  return (req, _res, next) => {
    if (!req.user) return next(E.unauthorized());
    const missing = perms.filter((p) => !req.permissions.has(p));
    if (missing.length) return next(E.forbidden('PERMISSION_DENIED', { missing }));
    next();
  };
}

/**
 * CSRF protection for cookie-authenticated, state-changing requests (double-submit token stored
 * on the session). Bearer requests (mobile) are not exposed to CSRF and are exempt.
 */
function csrf(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.authTransport !== 'cookie') return next();
  const sent = req.get('x-csrf-token');
  if (!sent || !req.session.csrf_token || sent !== req.session.csrf_token) {
    return next(E.forbidden('CSRF_TOKEN_INVALID'));
  }
  next();
}

module.exports = { resolveSession, requireAuth, requirePermission, csrf };
