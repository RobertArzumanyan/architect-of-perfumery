'use strict';
/**
 * Startup self-check: tells the developer in plain words when the database is unreachable or
 * migrations are pending, instead of letting every request fail later with a generic 500.
 * It never stops the process; it only logs.
 */
const fs = require('fs');
const path = require('path');
const pool = require('./pool');
const logger = require('../config/logger');

const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR || path.resolve(__dirname, '../../../database/migrations');

async function startupCheck() {
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    logger.error({ err: err.message },
      'DATABASE UNREACHABLE — start PostgreSQL and check DATABASE_URL in backend/.env');
    return;
  }
  try {
    let files = [];
    try {
      files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.+\.up\.sql$/.test(f)).map((f) => f.slice(0, 4));
    } catch { return; }
    let applied = new Set();
    try {
      const { rows } = await client.query('SELECT version FROM aop_meta.schema_migrations');
      applied = new Set(rows.map((r) => r.version));
    } catch { /* table missing = nothing applied */ }
    const pending = files.filter((v) => !applied.has(v));
    if (pending.length) {
      logger.error({ pending },
        'MIGRATIONS PENDING — run in backend/: npm run migrate && npm run seed:demo');
      return;
    }
    const { rows } = await client.query('SELECT count(*)::int AS n FROM products');
    if (!rows[0].n) logger.warn('Catalog is empty — run in backend/: npm run seed:demo');
    const admins = await client.query(
      `SELECT count(*)::int AS n FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.key = 'administrator'`,
    ).catch(() => null);
    if (admins && !admins.rows[0].n) logger.warn('No admin user — run in backend/: npm run create-admin');
  } catch (err) {
    logger.warn({ err: err.message }, 'startup self-check skipped');
  } finally {
    client.release();
  }
}

module.exports = { startupCheck };
