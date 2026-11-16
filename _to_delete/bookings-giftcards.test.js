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

describe('gift cards: purchase → issue once → redeem', () => {
  let app;
  before(async () => { app = await h.start(); });
  after(h.stop);

  it('buying a gift card (no product variant) issues exactly one card after payment', async () => {
    const design = (await h.db().query("SELECT id FROM gift_card_designs WHERE key = 'green'")).rows[0];
    const g = f.guest(app);
    const add = await g.call('post', '/api/v1/cart/gift-cards', { designId: design.id, amount: 25000, recipientName: 'R', recipientEmail: 'r@test.local' });
    assert.equal(add.status, 200, JSON.stringify(add.body));
    assert.equal(add.body.needsDelivery, false);
    const q = await g.call('get', '/api/v1/checkout/quote');
    const res = await g.call('post', '/api/v1/checkout/orders', { pricingHash: q.body.pricingHash, paymentMethod: 'card', email: 'buyer@test.local', phone: '+37400000000' }, { 'Idempotency-Key': f.uuid() });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const pay = (await h.db().query('SELECT p.id, p.amount_amd FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1', [res.body.order.number])).rows[0];
    const sandbox = require('../../src/integrations/payments').sandbox;
    const b = { payment_id: String(pay.id), event_id: 'gc-1', outcome: 'paid', amount: String(pay.amount_amd), currency: 'AMD' };
    await Promise.all([1, 2, 3].map((i) => request(app).post('/api/v1/payments/card/callback').send({ ...b, event_id: `gc-${i}`, signature: sandbox.sign({ ...b, event_id: `gc-${i}` }) })));
    const cards = (await h.db().query('SELECT initial_amd, balance_amd FROM gift_cards')).rows;
    assert.deepEqual(cards, [{ initial_amd: 25000, balance_amd: 25000 }]);
  });

  it('redeeming more than the balance is impossible; partial use leaves the rest', async () => {
    const p = await f.product({ price: 10000, stock: 10 });
    const codeHash = require('../../src/utils/crypto').sha256('ABCDABCDABCDABCD');
    await h.db().query("INSERT INTO gift_cards (code_hash, code_last4, initial_amd, balance_amd) VALUES ($1,'ABCD',25000,25000)", [codeHash]);
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const applied = await g.call('post', '/api/v1/cart/applied-gift-cards', { code: 'abcd-abcd-abcd-abcd' });
    assert.equal(applied.body.totals.giftCardApplied, 10000);
    assert.equal(applied.body.totals.total, 0);
    const res = await f.placeOrder(g, { paymentMethod: 'cod' });
    assert.equal(res.status, 201);
    assert.equal(res.body.order.paymentMethod, 'gift_card_only');
    const card = (await h.db().query('SELECT balance_amd FROM gift_cards WHERE code_hash = $1', [codeHash])).rows[0];
    assert.equal(card.balance_amd, 15000);
  });
});
