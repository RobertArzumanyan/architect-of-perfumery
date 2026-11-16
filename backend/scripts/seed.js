#!/usr/bin/env node
'use strict';
/**
 *   node scripts/seed.js                 reference data (roles, permissions, business rules, delivery, taxonomy) — every environment
 *   node scripts/seed.js --placeholders  + the Figma placeholder content (Perfume 01–09, CMS pages, homepage) — dev / staging / pre-launch
 *   node scripts/seed.js --placeholders --demo   + demo prices/stock for the placeholder perfumes (development only)
 * Seeds are idempotent and separate from migrations (Phase 2 §O.1).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const DIR = process.env.SEEDS_DIR || path.resolve(__dirname, '../../database/seeds');

(async () => {
  const files = ['001_reference.sql'];
  if (process.argv.includes('--placeholders')) files.push('002_figma_placeholders.sql');
  if (process.argv.includes('--demo')) {
    if (process.env.NODE_ENV === 'production') { console.error('--demo is development-only'); process.exit(1); }
    files.push('900_dev_demo_stock_prices.sql');
  }
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    for (const f of files) {
      await c.query('BEGIN');
      await c.query(fs.readFileSync(path.join(DIR, f), 'utf8'));
      await c.query('COMMIT');
      console.log(`✓ ${f}`);
    }
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error(e.message);
    process.exitCode = 1;
  } finally { await c.end(); }
  if (!process.exitCode && process.argv.includes('--demo')) {
    // Booking calendar: generate slots from the weekly rules for the next 120 days (the worker does this daily in production).
    const generator = require('../src/modules/bookings/slots.generator');
    const pool = require('../src/database/pool');
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10);
    const created = await generator.generateAll(null, from, to);
    console.log(`✓ booking slots ${from} → ${to}: ${JSON.stringify(created)}`);
    await pool.end();
  }
})();
