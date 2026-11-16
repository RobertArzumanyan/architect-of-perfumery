'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('bookings: capacity under concurrency, cancellation', () => {
  let app; let slotId;
  before(async () => {
    app = await h.start();
    const s = (await h.db().query(`INSERT INTO booking_slots (service_id, starts_at, ends_at, capacity)
       SELECT id, now() + interval '3 days', now() + interval '3 days 90 minutes', 3 FROM booking_services WHERE key = 'lab_visit' RETURNING id`)).rows[0];
    slotId = s.id;
  });
  after(h.stop);

  const book = (participants) => request(app).post('/api/v1/booking/bookings').set('Idempotency-Key', f.uuid())
    .send({ slotId, participants, firstName: 'A', lastName: 'B', phone: '+37400000000', email: 'b@test.local' });

  it('10 simultaneous single bookings on capacity 3 → exactly 3 succeed', async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => book(1)));
    assert.equal(rs.filter((r) => r.status === 201).length, 3);
    assert.ok(rs.filter((r) => r.status !== 201).every((r) => r.body.error.code === 'SLOT_FULL'));
  });

  it('cancelling frees the seat; a new booking then fits', async () => {
    const ref = (await h.db().query("SELECT ref FROM bookings WHERE status = 'confirmed' LIMIT 1")).rows[0].ref;
    const c = await request(app).post(`/api/v1/booking/bookings/${ref}/cancel`).send({ email: 'b@test.local' });
    assert.equal(c.status, 200);
    assert.equal((await book(1)).status, 201);
    const s = (await h.db().query('SELECT booked FROM booking_slots WHERE id = $1', [slotId])).rows[0];
    assert.equal(s.booked, 3);
  });

  it('.ics download for the confirmation page', async () => {
    const ref = (await h.db().query("SELECT ref FROM bookings WHERE status = 'confirmed' LIMIT 1")).rows[0].ref;
    const r = await request(app).get(`/api/v1/booking/bookings/${ref}/ics?email=b@test.local`);
    assert.equal(r.status, 200);
    assert.match(r.text, /BEGIN:VCALENDAR/);
  });
});
