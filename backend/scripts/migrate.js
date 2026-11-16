#!/usr/bin/env node
'use strict';
/**
 * Migration runner (Phase 2 §O.1).
 *   node scripts/migrate.js up                 apply all pending migrations
 *   node scripts/migrate.js down --to <ver>    revert down to (excluding) <ver>; blocked in production
 *   node scripts/migrate.js status             list applied / pending
 *   node scripts/migrate.js verify             fail if an applied file's checksum changed
 *
 * Guarantees: advisory lock (no concurrent runs), one transaction per migration, checksum
 * immutability, lock_timeout so a migration never blocks production traffic indefinitely.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');

const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR || path.resolve(__dirname, '../../database/migrations');
const LOCK_KEY = 74_201_901; // arbitrary constant shared by all runners
const NO_TX_MARKER = '-- migrate:no-transaction';

function listMigrations() {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.+\.up\.sql$/.test(f)).sort();
  return files.map((f) => {
    const version = f.slice(0, 4);
    const name = f.replace(/^\d{4}_/, '').replace(/\.up\.sql$/, '');
    const upPath = path.join(MIGRATIONS_DIR, f);
    const downPath = upPath.replace(/\.up\.sql$/, '.down.sql');
    const up = fs.readFileSync(upPath, 'utf8');
    return {
      version, name, up,
      down: fs.existsSync(downPath) ? fs.readFileSync(downPath, 'utf8') : null,
      checksum: crypto.createHash('sha256').update(up).digest('hex'),
    };
  });
}

async function ensureMeta(client) {
  await client.query('CREATE SCHEMA IF NOT EXISTS aop_meta');
  await client.query(`CREATE TABLE IF NOT EXISTS aop_meta.schema_migrations (
    version TEXT PRIMARY KEY, name TEXT NOT NULL, checksum_sha256 TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now(), duration_ms INTEGER NOT NULL, applied_by TEXT NOT NULL)`);
}

async function applied(client) {
  const { rows } = await client.query('SELECT version, name, checksum_sha256 FROM aop_meta.schema_migrations ORDER BY version');
  return new Map(rows.map((r) => [r.version, r]));
}

function verify(all, done) {
  const problems = [];
  for (const [version, row] of done) {
    const m = all.find((x) => x.version === version);
    if (!m) problems.push(`${version} is applied but its file is missing`);
    else if (m.checksum !== row.checksum_sha256) problems.push(`${version}_${m.name} was modified after being applied (checksum mismatch)`);
  }
  return problems;
}

async function run(client, sql, useTx) {
  if (useTx) await client.query('BEGIN');
  try {
    await client.query(sql);
    if (useTx) await client.query('COMMIT');
  } catch (e) {
    if (useTx) await client.query('ROLLBACK');
    throw e;
  }
}

async function main() {
  const [cmd = 'status', ...args] = process.argv.slice(2);
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("SET lock_timeout = '5s'");
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await ensureMeta(client);
    const all = listMigrations();
    const done = await applied(client);
    const problems = verify(all, done);

    if (cmd === 'verify') {
      if (problems.length) { problems.forEach((p) => console.error('✗', p)); process.exitCode = 1; }
      else console.log(`✓ ${done.size} applied migrations verified`);
      return;
    }
    if (problems.length) {
      problems.forEach((p) => console.error('✗', p));
      throw new Error('Refusing to migrate: applied migrations were changed. Write a new migration instead.');
    }
    if (cmd === 'status') {
      for (const m of all) console.log(`${done.has(m.version) ? 'applied ' : 'pending '} ${m.version}_${m.name}`);
      return;
    }
    if (cmd === 'up') {
      const pending = all.filter((m) => !done.has(m.version));
      if (!pending.length) { console.log('Database is up to date.'); return; }
      for (const m of pending) {
        const t0 = Date.now();
        const useTx = !m.up.startsWith(NO_TX_MARKER);
        await run(client, m.up + `\n;INSERT INTO aop_meta.schema_migrations (version,name,checksum_sha256,duration_ms,applied_by)
          VALUES ('${m.version}', '${m.name.replace(/'/g, "''")}', '${m.checksum}', ${0}, current_user);`, useTx);
        await client.query('UPDATE aop_meta.schema_migrations SET duration_ms=$2 WHERE version=$1', [m.version, Date.now() - t0]);
        console.log(`↑ ${m.version}_${m.name} (${Date.now() - t0} ms)`);
      }
      return;
    }
    if (cmd === 'down') {
      if (process.env.NODE_ENV === 'production' && !args.includes('--force-production')) {
        throw new Error('down is blocked in production (Phase 2 §O.3). Restore from backup or write a forward fix.');
      }
      const toIdx = args.indexOf('--to');
      const target = toIdx >= 0 ? args[toIdx + 1] : null;
      const appliedDesc = all.filter((m) => done.has(m.version)).reverse();
      const toRevert = target ? appliedDesc.filter((m) => m.version > target) : appliedDesc.slice(0, 1);
      for (const m of toRevert) {
        if (!m.down) throw new Error(`${m.version}_${m.name} has no down migration`);
        await run(client, m.down + `\n;DELETE FROM aop_meta.schema_migrations WHERE version='${m.version}';`, true);
        console.log(`↓ ${m.version}_${m.name}`);
      }
      return;
    }
    throw new Error(`Unknown command: ${cmd}`);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
