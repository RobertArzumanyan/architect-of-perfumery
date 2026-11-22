'use strict';
/**
 * Integration test harness: creates a throwaway database per test file, applies every migration
 * and the reference seed, then builds the Express app against it.
 *   TEST_DATABASE_ADMIN_URL=postgres://aop:aop@localhost:5432/postgres  (a role allowed to CREATE DATABASE)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL || 'postgres://aop:aop_dev_password@localhost:5432/postgres';
const ROOT = path.resolve(__dirname, '../../../database');
let dbName; let pool;

async function start({ placeholders = false } = {}) {
  dbName = `aop_test_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const url = new URL(ADMIN_URL); url.pathname = `/${dbName}`;
  process.env.DATABASE_URL = url.toString();
  process.env.NODE_ENV = 'test';
  process.env.PAYMENT_SANDBOX_ENABLED = 'true';   // enables the mock card gateway (never in production)
  process.env.PAYMENT_CONFIG_KEY = process.env.PAYMENT_CONFIG_KEY || crypto.randomBytes(32).toString('base64');
  process.env.PAYMENT_HTTP_TIMEOUT_MS = process.env.PAYMENT_HTTP_TIMEOUT_MS || '1500';
  process.env.LOG_LEVEL = 'silent';

  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  for (const f of fs.readdirSync(path.join(ROOT, 'migrations')).filter((x) => x.endsWith('.up.sql')).sort()) {
    await c.query(fs.readFileSync(path.join(ROOT, 'migrations', f), 'utf8'));
  }
  await c.query(fs.readFileSync(path.join(ROOT, 'seeds/001_reference.sql'), 'utf8'));
  if (placeholders) await c.query(fs.readFileSync(path.join(ROOT, 'seeds/002_figma_placeholders.sql'), 'utf8'));
  await c.end();

  pool = require('../../src/database/pool');
  const { createApp } = require('../../src/app');
  return createApp();
}

async function stop() {
  if (pool) await pool.end().catch(() => {});
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
}

const db = () => require('../../src/database/pool');

module.exports = { start, stop, db };
