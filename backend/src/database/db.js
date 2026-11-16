'use strict';
/**
 * Data-access helpers. Repositories accept an optional `client` so the same function can run
 * standalone or inside a transaction (Phase 2 §M.2 transaction boundaries).
 */
const pool = require('./pool');
const { AppError } = require('../utils/errors');

/** Run a query on the given client (transaction) or on the pool. */
function q(client, text, params) {
  return (client || pool).query(text, params);
}

async function one(client, text, params) {
  const { rows } = await q(client, text, params);
  return rows[0] || null;
}

async function many(client, text, params) {
  const { rows } = await q(client, text, params);
  return rows;
}

/**
 * Execute fn(client) inside BEGIN/COMMIT. Rolls back on any error.
 * Lock timeouts (55P03) and serialization/deadlock errors become a retryable 503.
 */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* connection may be broken */ }
    if (err && ['55P03', '40001', '40P01'].includes(err.code)) {
      throw new AppError(503, 'RETRY', 'errors.retry', { reason: err.code });
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { q, one, many, withTransaction, pool };
