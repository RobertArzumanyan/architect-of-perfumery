'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('bookings: pending workflow, capacity under concurrency, admin management', () => {
  let app; let slotId; let admin;
  before(async () => {
    app = await h.start();
    const s = (await h.db().query(`INSERT INTO booking_slots (service_id, starts_at, ends_at, capacity)
       SELECT id, now() + interval '3 days', now() + interval '3 days 90 minutes', 3 FROM booking_services WHERE key = 'lab_visit' RETURNING id`)).rows[0];
    slotId = s.id;
    admin = await f.client(app, await f.userWithRole('administrator'));
  });
  after(h.stop);

  let n = 0;
  const book = (participants, extra = {}) => { n += 1; return request(app).post('/api/v1/booking/bookings').set('Idempotency-Key', f.uuid())
    .send({ slotId, participants, firstName: 'Anna', lastName: 'Petrosyan', phone: `+374 91 00 00 ${String(n).padStart(2, '0')}`, email: `b${n}@test.local`, ...extra }); };

  it('10 simultaneous single bookings on capacity 3 → exactly 3 succeed, all pending', async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => book(1)));
    assert.equal(rs.filter((r) => r.status === 201).length, 3);
    assert.ok(rs.filter((r) => r.status !== 201).every((r) => r.body.error.code === 'SLOT_FULL'));
    assert.ok(rs.filter((r) => r.status === 201).every((r) => r.body.status === 'pending' && /^B\d{6}$/.test(r.body.ref)));
    const notes = (await h.db().query("SELECT COUNT(*)::int AS n FROM admin_notifications WHERE type = 'booking_created'")).rows[0].n;
    assert.equal(notes, 3);
  });

  it('server-side validation rejects bad names, phones and emails', async () => {
    const r = await book(1, { firstName: '1234', phone: 'abc', email: 'nope' });
    assert.equal(r.status, 422);
    const paths = r.body.error.details.map((d) => d.path);
    for (const p of ['firstName', 'phone', 'email']) assert.ok(paths.includes(p), p);
  });

  it('admin endpoints require the bookings.manage permission', async () => {
    assert.equal((await request(app).get('/api/v1/admin/bookings')).status, 401);
  });

  it('admin sees new pending bookings, opens one (marked seen) and confirms it', async () => {
    const sum = await admin.get('/api/v1/admin/bookings/summary');
    assert.equal(sum.body.pending, 3); assert.equal(sum.body.new, 3);
    const list = await admin.get('/api/v1/admin/bookings?status=pending&only_new=1');
    assert.equal(list.body.total, 3);
    const id = list.body.items[0].id;
    const d = await admin.get(`/api/v1/admin/bookings/${id}`);
    assert.deepEqual(d.body.transitions, ['confirmed', 'cancelled']);
    const bad = await admin.patch(`/api/v1/admin/bookings/${id}`).send({ status: 'completed' });
    assert.equal(bad.status, 409);
    const ok = await admin.patch(`/api/v1/admin/bookings/${id}`).send({ status: 'confirmed' });
    assert.equal(ok.status, 200); assert.equal(ok.body.status, 'confirmed'); assert.equal(ok.body.history.length, 1);
    const sum2 = await admin.get('/api/v1/admin/bookings/summary');
    assert.equal(sum2.body.pending, 2); assert.equal(sum2.body.new, 2);
  });

  it('cancelling frees the seat; a new booking then fits', async () => {
    const { ref, email } = (await h.db().query("SELECT ref, email FROM bookings WHERE status = 'pending' LIMIT 1")).rows[0];
    const c = await request(app).post(`/api/v1/booking/bookings/${ref}/cancel`).send({ email });
    assert.equal(c.status, 200);
    assert.equal((await book(1)).status, 201);
    const s = (await h.db().query('SELECT booked FROM booking_slots WHERE id = $1', [slotId])).rows[0];
    assert.equal(s.booked, 3);
  });

  it('.ics download for the confirmation page', async () => {
    const { ref, email } = (await h.db().query("SELECT ref, email FROM bookings WHERE status = 'confirmed' LIMIT 1")).rows[0];
    const r = await request(app).get(`/api/v1/booking/bookings/${ref}/ics?email=${email}`);
    assert.equal(r.status, 200);
    assert.match(r.text, /BEGIN:VCALENDAR/);
  });
});
