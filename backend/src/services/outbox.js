'use strict';
/**
 * Transactional email outbox (Phase 2 §M.1): rows are written in the same transaction as the
 * business change and sent later by the worker. dedupe_key prevents duplicate emails.
 */
const { q } = require('../database/db');

function enqueue(client, { dedupeKey, to, template, locale = 'en', payload = {}, sendAfter = null }) {
  return q(client,
    `INSERT INTO email_outbox (dedupe_key, to_email, template_key, locale, payload, next_attempt_at)
     VALUES ($1,$2,$3,$4,$5, COALESCE($6, now())) ON CONFLICT (dedupe_key) DO NOTHING`,
    [dedupeKey, to, template, locale, payload, sendAfter]);
}

module.exports = { enqueue };
