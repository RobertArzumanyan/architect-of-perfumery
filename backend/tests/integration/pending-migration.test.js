'use strict';
/**
 * Regression (QA: laboratory booking "could not be saved", checkout without payment methods, contact page not
 * loading): with migration 0009 still pending, the legal tables do not exist. The storefront must keep working —
 * bootstrap loads and a booking request is saved — instead of failing with "relation does not exist" (HTTP 500).
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('storefront while migration 0009 is pending', () => {
  let app; let slotId;
  before(async () => {
    app = await h.start();
    // simulate a database where 0009 has not run yet (this test database only)
    await h.db().query('ALTER TABLE legal_policy_versions RENAME TO legal_policy_versions_hidden');
    await h.db().query('ALTER TABLE booking_services RENAME COLUMN visit_price_amd TO visit_price_amd_hidden');
    slotId = (await h.db().query(`INSERT INTO booking_slots (service_id, starts_at, ends_at, capacity)
      SELECT id, now() + interval '6 days', now() + interval '6 days 90 minutes', 4 FROM booking_services WHERE key = 'lab_visit' RETURNING id`)).rows[0].id;
  });
  after(async () => {
    await h.db().query('ALTER TABLE legal_policy_versions_hidden RENAME TO legal_policy_versions');
    await h.db().query('ALTER TABLE booking_services RENAME COLUMN visit_price_amd_hidden TO visit_price_amd');
    await h.stop();
  });

  const book = (email) => request(app).post('/api/v1/booking/bookings').set('Idempotency-Key', f.uuid())
    .send({ slotId, participants: 1, firstName: 'Test', lastName: 'Visitor', phone: '+374 91 00 00 01', email });

  it('bootstrap still loads with payment and delivery methods', async () => {
    const r = await request(app).get('/api/v1/public/bootstrap');
    assert.equal(r.status, 200);
    assert.ok(r.body.paymentMethods.length > 0 && r.body.deliveryMethods.length > 0);
    assert.deepEqual(r.body.legal.policies, []);
  });

  it('the laboratory service list still loads (no 0009 price column yet)', async () => {
    const r = await request(app).get('/api/v1/booking/services');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const lab = r.body.items.find((x) => x.key === 'lab_visit');
    assert.ok(lab); assert.equal(lab.visit_price_amd, null);
  });

  it('a booking request is saved once, as pending (development)', async () => {
    const r = await book('pending-mig@test.local');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'pending');
    const { rows } = await h.db().query("SELECT count(*)::int AS n FROM bookings WHERE email = 'pending-mig@test.local'");
    assert.equal(rows[0].n, 1);
  });

  it('production refuses with a clear 503 instead of an internal error, and books nothing', async () => {
    const env = require('../../src/config/env');
    const prev = env.NODE_ENV; env.NODE_ENV = 'production';
    try {
      const r = await book('pending-mig-prod@test.local');
      assert.equal(r.status, 503); assert.equal(r.body.error.code, 'TERMS_NOT_PUBLISHED');
    } finally { env.NODE_ENV = prev; }
    const { rows } = await h.db().query("SELECT count(*)::int AS n FROM bookings WHERE email = 'pending-mig-prod@test.local'");
    assert.equal(rows[0].n, 0);
  });
});
