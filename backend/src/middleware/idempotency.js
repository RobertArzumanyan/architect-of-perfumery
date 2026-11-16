'use strict';
/**
 * Idempotency-Key handling for unsafe POSTs that create things (Phase 2 §D additions).
 * - Missing key → 400.
 * - Same key + same body (+ same caller) → the original response is replayed.
 * - Same key + different body → 409 IDEMPOTENCY_MISMATCH.
 * - Same key while the first request is still running → 409 IDEMPOTENCY_IN_PROGRESS.
 */
const crypto = require('crypto');
const { q, one } = require('../database/db');
const { E } = require('../utils/errors');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = function idempotency(scope) {
  return async (req, res, next) => {
    try {
      const key = req.get('idempotency-key');
      if (!key || !UUID.test(key)) return next(E.badRequest('IDEMPOTENCY_KEY_REQUIRED'));
      const caller = req.user ? `u:${req.user.id}` : `g:${req.get('x-cart-token') || req.ip}`;
      const hash = crypto.createHash('sha256').update(JSON.stringify({ caller, body: req.body })).digest('hex');

      const inserted = await one(null,
        `INSERT INTO idempotency_keys (key, scope, request_hash) VALUES ($1,$2,$3)
         ON CONFLICT (key) DO NOTHING RETURNING key`, [key, scope, hash]);
      if (!inserted) {
        const prev = await one(null, 'SELECT scope, request_hash, response_code, response_body FROM idempotency_keys WHERE key=$1', [key]);
        if (!prev || prev.scope !== scope || prev.request_hash !== hash) return next(E.conflict('IDEMPOTENCY_MISMATCH'));
        if (prev.response_code == null) return next(E.conflict('IDEMPOTENCY_IN_PROGRESS'));
        res.set('Idempotent-Replay', 'true');
        return res.status(prev.response_code).json(prev.response_body);
      }

      // Capture the response so a retry gets exactly the same answer.
      const originalJson = res.json.bind(res);
      res.json = (body) => {
        const store = res.statusCode < 500
          ? q(null, 'UPDATE idempotency_keys SET response_code=$2, response_body=$3 WHERE key=$1', [key, res.statusCode, body])
          : q(null, 'DELETE FROM idempotency_keys WHERE key=$1', [key]); // 5xx: allow a clean retry
        store.catch(() => {}).finally(() => originalJson(body));
        return res;
      };
      next();
    } catch (err) { next(err); }
  };
};
