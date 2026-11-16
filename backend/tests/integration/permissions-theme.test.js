'use strict';
/** RBAC limits and the global Christmas Mode switch. */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('permissions and theme', () => {
  let app; let admin; let editor; let customer;
  before(async () => {
    app = await h.start();
    admin = await f.client(app, await f.userWithRole('administrator'));
    editor = await f.client(app, await f.userWithRole('editor'));
    customer = await f.client(app, await f.userWithRole(null));
  });
  after(h.stop);

  it('anonymous → 401 on admin routes; customer → 403; admin → 200', async () => {
    assert.equal((await request(app).get('/api/v1/admin/orders')).status, 401);
    const c = await customer.get('/api/v1/admin/orders');
    assert.equal(c.status, 403);
    assert.deepEqual(c.body.error.details.missing, ['orders.manage']);
    assert.equal((await admin.get('/api/v1/admin/orders')).status, 200);
  });

  it('editor (proposal D23) can manage content but not orders, users or the theme switch', async () => {
    assert.equal((await editor.get('/api/v1/admin/pages')).status, 200);
    assert.equal((await editor.get('/api/v1/admin/orders')).status, 403);
    assert.equal((await editor.get('/api/v1/admin/users')).status, 403);
    assert.equal((await editor.put('/api/v1/admin/settings/christmas-mode').send({ enabled: true })).status, 403);
  });

  it('Christmas Mode is global: one admin switch changes the theme for every visitor and persists', async () => {
    assert.equal((await request(app).get('/api/v1/public/theme')).body.theme, 'regular');
    const r = await admin.put('/api/v1/admin/settings/christmas-mode').send({ enabled: true });
    assert.equal(r.status, 200);
    assert.equal(r.body.theme, 'christmas');
    const anon = await request(app).get('/api/v1/public/theme');
    assert.equal(anon.body.theme, 'christmas');
    assert.ok(anon.body.version > 1);
    const row = (await h.db().query('SELECT christmas_mode FROM site_settings')).rows[0];
    assert.equal(row.christmas_mode, true, 'stored in PostgreSQL');
    const audit = (await h.db().query("SELECT COUNT(*)::int AS n FROM audit_log WHERE action = 'theme.toggle'")).rows[0];
    assert.equal(audit.n, 1);
    await admin.put('/api/v1/admin/settings/christmas-mode').send({ enabled: false });
  });

  it('customers cannot read other customers’ orders', async () => {
    const other = (await h.db().query("INSERT INTO orders (checkout_idempotency_key, user_id, email, locale, payment_method, subtotal_amd, total_amd, pricing_snapshot, theme_at_purchase) SELECT gen_random_uuid(), id, email, 'en', 'cod', 0, 0, '{}', 'regular' FROM users WHERE id <> 0 LIMIT 1 RETURNING order_number")).rows[0];
    const r = await customer.get(`/api/v1/account/orders/${encodeURIComponent(other.order_number.replace('#', ''))}`);
    assert.equal(r.status, 404);
  });
});
