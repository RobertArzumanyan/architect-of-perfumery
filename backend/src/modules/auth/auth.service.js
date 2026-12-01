'use strict';
const { withTransaction, one } = require('../../database/db');
const repo = require('./auth.repository');
const sessions = require('./session.service');
const password = require('./password');
const outbox = require('../../services/outbox');
const env = require('../../config/env');
const { E } = require('../../utils/errors');
const { sha256, randomToken } = require('../../utils/crypto');

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

async function register(input, ctx) {
  await password.assertPolicy(input.password);
  const passwordHash = await password.hash(input.password);
  return withTransaction(async (c) => {
    if (await repo.findByEmail(c, input.email)) throw E.conflict('EMAIL_TAKEN');
    const user = await repo.insertUser(c, { ...input, passwordHash, locale: input.locale || ctx.locale });
    const s = await sessions.create(c, user.id, ctx);
    await outbox.enqueue(c, { dedupeKey: `welcome:${user.id}`, to: user.email, template: 'welcome', locale: user.preferred_locale, payload: { firstName: user.first_name } });
    await sendVerification(c, user);
    return { user, ...s };
  });
}

/* ---------------------------------------------------------------- e-mail verification */
const VERIFY_HOURS = 24;
const RESEND_SECONDS = 60;
const localePath = (l) => (['hy', 'ru'].includes(l) ? `/${l}` : '');

/** Issues a fresh link (older unused links of this user stop working) and queues the e-mail via the outbox. */
async function sendVerification(c, user) {
  const token = randomToken(32);
  await c.query("UPDATE email_verifications SET expires_at = LEAST(expires_at, now()) WHERE user_id = $1 AND used_at IS NULL", [user.id]);
  await c.query(`INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ($1, $2, $3, now() + interval '${VERIFY_HOURS} hours')`,
    [user.id, user.email, sha256(token)]);
  await outbox.enqueue(c, {
    dedupeKey: `email_verification:${sha256(token)}`, to: user.email, template: 'email_verification', locale: user.preferred_locale,
    payload: { firstName: user.first_name, url: `${env.PUBLIC_WEB_URL}${localePath(user.preferred_locale)}/verify-email/${token}`, hours: VERIFY_HOURS },
  });
}

/**
 * Opens a verification link. Result: 'verified' | 'already_verified'. A used link of a verified account answers
 * 'already_verified' (opening it twice is harmless); unknown links → 400 VERIFICATION_TOKEN_INVALID; expired or
 * replaced links → 400 VERIFICATION_TOKEN_EXPIRED; a link for an address the account no longer uses is invalid.
 */
async function verifyEmail({ token }) {
  return withTransaction(async (c) => {
    const v = await one(c, `SELECT ev.*, u.email AS current_email, u.email_verified_at FROM email_verifications ev
                              JOIN users u ON u.id = ev.user_id WHERE ev.token_hash = $1 FOR UPDATE OF ev`, [sha256(token)]);
    if (!v || String(v.email).toLowerCase() !== String(v.current_email).toLowerCase()) throw E.badRequest('VERIFICATION_TOKEN_INVALID');
    if (v.used_at) {
      if (v.email_verified_at) return { status: 'already_verified' };
      throw E.badRequest('VERIFICATION_TOKEN_INVALID');
    }
    if (new Date(v.expires_at) <= new Date()) {
      if (v.email_verified_at) return { status: 'already_verified' };
      throw E.badRequest('VERIFICATION_TOKEN_EXPIRED');
    }
    await c.query('UPDATE email_verifications SET used_at = now() WHERE id = $1', [v.id]);
    const u = await one(c, 'UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 RETURNING email_verified_at', [v.user_id]);
    return { status: 'verified', verifiedAt: u.email_verified_at };
  });
}

/** Signed-in user asks for a new link; at most one per minute (plus the auth rate limiter on the route). */
async function resendVerification(userId) {
  return withTransaction(async (c) => {
    const user = await one(c, 'SELECT id, email, first_name, preferred_locale, email_verified_at FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (user.email_verified_at) return { status: 'already_verified' };
    const last = await one(c, 'SELECT created_at FROM email_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [userId]);
    const wait = last ? RESEND_SECONDS - Math.floor((Date.now() - new Date(last.created_at).getTime()) / 1000) : 0;
    if (wait > 0) throw E.tooMany('VERIFICATION_RESEND_TOO_SOON', { retryAfter: wait });
    await sendVerification(c, user);
    return { status: 'sent' };
  });
}

async function login({ email, password: pw }, ctx) {
  const user = await repo.findByEmail(null, email);
  if (!user || !user.is_active || user.anonymized_at) {
    await password.verify(pw, password.DUMMY);
    throw E.unauthorized('INVALID_CREDENTIALS');
  }
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw E.tooMany('ACCOUNT_TEMPORARILY_LOCKED');
  }
  const ok = await password.verify(pw, user.password_hash);
  if (!ok) {
    await repo.recordFailedLogin(null, user.id, LOCK_MINUTES, MAX_ATTEMPTS);
    throw E.unauthorized('INVALID_CREDENTIALS');
  }
  return withTransaction(async (c) => {
    await repo.recordSuccessfulLogin(c, user.id);
    const s = await sessions.create(c, user.id, ctx);
    return {
      user: { id: user.id, email: user.email, firstName: user.first_name, lastName: user.last_name, phone: user.phone, preferredLocale: user.preferred_locale },
      ...s,
    };
  });
}

/** Always succeeds from the caller's point of view (no account enumeration). */
async function forgotPassword({ email }, locale) {
  const user = await repo.findByEmail(null, email);
  if (!user || !user.is_active) return;
  const token = randomToken(32);
  await withTransaction(async (c) => {
    await repo.insertReset(c, user.id, sha256(token));
    await outbox.enqueue(c, {
      dedupeKey: `password_reset:${sha256(token)}`, to: user.email, template: 'password_reset',
      locale: user.preferred_locale || locale,
      payload: { firstName: user.first_name, url: `${env.PUBLIC_WEB_URL}/reset-password/${token}` },
    });
  });
}

async function resetPassword({ token, password: pw }) {
  await password.assertPolicy(pw);
  const hash = await password.hash(pw);
  await withTransaction(async (c) => {
    const row = await repo.consumeReset(c, sha256(token));
    if (!row) throw E.badRequest('RESET_TOKEN_INVALID');
    await repo.updatePassword(c, row.user_id, hash);
    await sessions.destroyAllForUser(c, row.user_id); // sign out everywhere
  });
}

async function acceptInvite({ token, password: pw, firstName, lastName }, ctx) {
  await password.assertPolicy(pw);
  const hash = await password.hash(pw);
  return withTransaction(async (c) => {
    const inv = await one(c,
      `UPDATE admin_invitations SET accepted_at = now()
        WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now() RETURNING email, role_id`, [sha256(token)]);
    if (!inv) throw E.badRequest('INVITATION_INVALID');
    let user = await repo.findByEmail(c, inv.email);
    if (!user) user = await repo.insertUser(c, { email: inv.email, passwordHash: hash, firstName, lastName, locale: ctx.locale });
    else await repo.updatePassword(c, user.id, hash);
    await c.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [user.id, inv.role_id]);
    const s = await sessions.create(c, user.id, ctx);
    return { user, ...s };
  });
}

module.exports = { register, login, forgotPassword, resetPassword, acceptInvite, verifyEmail, resendVerification };
