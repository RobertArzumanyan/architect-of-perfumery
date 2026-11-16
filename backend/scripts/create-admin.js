#!/usr/bin/env node
'use strict';
/**
 * Creates (or promotes) the first Administrator. No default password is ever shipped (Phase 2 §H).
 *   ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='…' node scripts/create-admin.js
 * or run without env vars to be prompted (password input is hidden).
 */
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');

function ask(q, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (!s.includes(q)) rl.output.write('*'); else rl.output.write(s); };
    rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

(async () => {
  const email = (process.env.ADMIN_EMAIL || await ask('Admin email: ')).toLowerCase();
  const password = process.env.ADMIN_PASSWORD || await ask('Password (min 12 chars): ', true);
  const firstName = process.env.ADMIN_FIRST_NAME || 'Admin';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('invalid email');
  if (password.length < 12) throw new Error('administrator password must be at least 12 characters');
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    const hash = await bcrypt.hash(password, 12);
    const u = await c.query(`INSERT INTO users (email, password_hash, first_name) VALUES ($1,$2,$3)
                             ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = true RETURNING id`, [email, hash, firstName]);
    const role = await c.query("SELECT id FROM roles WHERE key = 'administrator'");
    if (!role.rows[0]) throw new Error('roles missing: run `npm run seed` first');
    await c.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.rows[0].id, role.rows[0].id]);
    await c.query("INSERT INTO audit_log (action, entity, entity_id, diff) VALUES ('admin.bootstrap','users',$1,$2)", [String(u.rows[0].id), { email }]);
    await c.query('COMMIT');
    console.log(`✓ Administrator ready: ${email}`);
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { await c.end(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
