'use strict';
/**
 * Background worker (separate process: `npm run worker`). Every job is safe to run on several
 * workers at once (SKIP LOCKED / idempotent upserts) and singleton jobs take an advisory lock.
 */
const logger = require('../config/logger');
const pool = require('../database/pool');
const payments = require('../modules/payments/payments.service');
const paymentLifecycle = require('../modules/payments/lifecycle.service');
const outbox = require('./outbox.job');
const integrity = require('./integrity.job');
const generator = require('../modules/bookings/slots.generator');

const LOCKS = { integrity: 74_201_902, slots: 74_201_903, cleanup: 74_201_904 };

async function singleton(key, fn) {
  const c = await pool.connect();
  try {
    const { rows } = await c.query('SELECT pg_try_advisory_lock($1) AS ok', [key]);
    if (!rows[0].ok) return null;
    try { return await fn(); } finally { await c.query('SELECT pg_advisory_unlock($1)', [key]); }
  } finally { c.release(); }
}

const jobs = [
  { name: 'expire_holds', every: 60_000, run: () => payments.expireHolds() },
  // card payments: verify pending / uncertain attempts with the bank (SKIP LOCKED, safe on several workers)
  { name: 'reconcile_payments', every: 60_000, run: () => paymentLifecycle.reconcile() },
  { name: 'outbox', every: 15_000, run: () => outbox.run() },
  { name: 'generate_slots', every: 6 * 3600_000, run: () => singleton(LOCKS.slots, () => {
    const from = new Date().toISOString().slice(0, 10); const to = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10);
    return generator.generateAll(null, from, to);
  }) },
  { name: 'cleanup', every: 3600_000, run: () => singleton(LOCKS.cleanup, async () => {
    await pool.query('DELETE FROM sessions WHERE expires_at < now()');
    await pool.query("DELETE FROM idempotency_keys WHERE created_at < now() - interval '7 days'");
    await pool.query("DELETE FROM carts WHERE expires_at < now() AND user_id IS NULL");
    await pool.query("DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'");
    await pool.query("DELETE FROM email_verifications WHERE expires_at < now() - interval '30 days'").catch(() => {});
  }) },
  { name: 'integrity', every: 24 * 3600_000, run: () => singleton(LOCKS.integrity, async () => {
    const r = await integrity.run();
    if (!r.ok) {
      logger.error({ results: r.results }, 'INTEGRITY CHECK FAILED');
      await pool.query("INSERT INTO admin_notifications (type, payload) VALUES ('integrity_failed', $1)", [r]);
    }
    return r.ok;
  }) },
];

const timers = [];
for (const j of jobs) {
  const tick = async () => {
    try { const out = await j.run(); if (out) logger.debug({ job: j.name, out }, 'job ran'); }
    catch (err) { logger.error({ err, job: j.name }, 'job failed'); }
  };
  tick();
  timers.push(setInterval(tick, j.every));
}
logger.info({ jobs: jobs.map((j) => j.name) }, 'worker started');

process.on('SIGTERM', async () => { timers.forEach(clearInterval); await pool.end(); process.exit(0); });
