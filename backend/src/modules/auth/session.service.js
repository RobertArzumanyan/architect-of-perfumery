'use strict';
/**
 * Opaque session tokens (ADR-001 §2). Only SHA-256(token) is stored in sessions.sid.
 */
const env = require('../../config/env');
const { one, many, q } = require('../../database/db');
const { sha256, randomToken } = require('../../utils/crypto');

const COOKIE_NAME = 'aop_session';
const ttlMs = () => env.SESSION_TTL_DAYS * 24 * 3600 * 1000;

async function create(client, userId, { clientType = 'web', userAgent, ip } = {}) {
  const token = randomToken(32);
  const csrfToken = randomToken(24);
  await q(client,
    `INSERT INTO sessions (sid, user_id, data, expires_at, client, csrf_token, user_agent, ip)
     VALUES ($1,$2,'{}',now() + ($3 || ' milliseconds')::interval,$4,$5,$6,$7)`,
    [sha256(token), userId, String(ttlMs()), clientType, csrfToken, userAgent?.slice(0, 300) || null, ip || null]);
  return { token, csrfToken };
}

async function findActive(token) {
  const row = await one(null,
    `SELECT s.sid, s.user_id, s.csrf_token, s.client, s.expires_at,
            u.id, u.email, u.first_name, u.last_name, u.phone, u.preferred_locale, u.is_active, u.email_verified_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.sid = $1 AND s.expires_at > now() AND u.is_active AND u.anonymized_at IS NULL`, [sha256(token)]);
  if (!row) return null;
  const perms = await many(null,
    `SELECT DISTINCT p.key FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
      WHERE ur.user_id = $1`, [row.user_id]);
  // sliding activity timestamp, at most once a minute (cheap)
  q(null, "UPDATE sessions SET last_seen_at = now() WHERE sid = $1 AND last_seen_at < now() - interval '1 minute'", [row.sid]).catch(() => {});
  return {
    session: { sid: row.sid, csrf_token: row.csrf_token, client: row.client },
    user: { id: row.id, email: row.email, firstName: row.first_name, lastName: row.last_name, phone: row.phone, preferredLocale: row.preferred_locale, emailVerified: !!row.email_verified_at },
    permissions: perms.map((p) => p.key),
  };
}

const destroy = (client, sid) => q(client, 'DELETE FROM sessions WHERE sid = $1', [sid]);
const destroyAllForUser = (client, userId, exceptSid = null) =>
  q(client, 'DELETE FROM sessions WHERE user_id = $1 AND ($2::text IS NULL OR sid <> $2)', [userId, exceptSid]);

function setCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/',
    domain: env.COOKIE_DOMAIN, maxAge: ttlMs(),
  });
}
const clearCookie = (res) => res.clearCookie(COOKIE_NAME, { path: '/', domain: env.COOKIE_DOMAIN });

module.exports = { COOKIE_NAME, create, findActive, destroy, destroyAllForUser, setCookie, clearCookie };
