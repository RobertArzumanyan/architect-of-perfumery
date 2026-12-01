// READ-ONLY: which payment gateways are configured (names of secret fields only — never values) and which payment methods are enabled.
'use strict';
const path = require('path');
const backend = path.resolve(__dirname, '..', 'backend');
require(path.join(backend, 'node_modules', 'dotenv')).config({ path: path.join(backend, '.env') });
const { Client } = require(path.join(backend, 'node_modules', 'pg'));
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  await c.query('BEGIN READ ONLY');
  const show = async (label, sql) => { try { const r = await c.query(sql); console.log(`--- ${label}`); for (const x of r.rows) console.log(JSON.stringify(x)); } catch (e) { console.log(`--- ${label}: ${e.message}`); } };
  await show('gateway configs', `SELECT gateway, mode, is_active, public_config, secret_fields, last_test_ok, last_test_at FROM payment_gateway_configs ORDER BY gateway`);
  await show('payment methods', `SELECT provider, is_enabled, public_config FROM payment_settings ORDER BY 1`);
  console.log(`PAYMENT_SANDBOX_ENABLED=${process.env.PAYMENT_SANDBOX_ENABLED} IDRAM_RECEIVER_ID set=${!!process.env.IDRAM_RECEIVER_ID} IDRAM_SECRET_KEY set=${!!process.env.IDRAM_SECRET_KEY} CARD_GATEWAY_NAME=${process.env.CARD_GATEWAY_NAME || ''} CARD_GATEWAY_BASE_URL set=${!!process.env.CARD_GATEWAY_BASE_URL} SMTP_HOST set=${!!process.env.SMTP_HOST}`);
  await c.query('ROLLBACK'); await c.end();
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
