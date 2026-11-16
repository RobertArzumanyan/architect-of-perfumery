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
    return { user, ...s };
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

module.exports = { register, login, forgotPassword, resetPassword, acceptInvite };
