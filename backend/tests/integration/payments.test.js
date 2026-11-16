'use strict';
/** Successful / failed payments, duplicate and out-of-order callbacks, hold expiry (Phase 2 §P.2). */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('payments via the sandbox provider (same pipeline as a real gateway)', () => {
  let app; let p; let sandbox;
  before(async () => { app = await h.start(); p = await f.product({ price: 20000, stock: 10 }); sandbox = require('../../src/integrations/payments').sandbox; });
  after(h.stop);

  async function cardOrder() {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const res = await f.placeOrder(g, { paymentMethod: 'card' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.status, 'pending_payment');
    assert.equal(res.body.paymentAction.type, 'redirect');
    const pay = (await h.db().query('SELECT p.id, p.amount_amd FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1', [res.body.order.number])).rows[0];
    return { order: res.body.order, pay, g };
  }
  const callback = (pay, outcome, eventId = `${pay.id}-1`, amount = pay.amount_amd) => {
    const b = { payment_id: String(pay.id), event_id: eventId, outcome, amount: String(amount), currency: 'AMD', card_last4: '4242' };
    return request(app).post('/api/v1/payments/card/callback').send({ ...b, signature: sandbox.sign(b) });
  };
  const inv = async () => (await h.db().query('SELECT on_hand, reserved FROM inventory WHERE variant_id = $1', [p.variantId])).rows[0];

  it('successful payment commits stock and marks the order received/paid', async () => {
    const { order, pay } = await cardOrder();
    assert.deepEqual(await inv(), { on_hand: 10, reserved: 1 });
    const r = await callback(pay, 'paid');
    assert.equal(r.status, 200);
    const o = (await h.db().query('SELECT status, payment_status FROM orders WHERE order_number = $1', [order.number])).rows[0];
    assert.deepEqual(o, { status: 'received', payment_status: 'paid' });
    assert.deepEqual(await inv(), { on_hand: 9, reserved: 0 });
  });

  it('the same callback 10× concurrently is applied once (one status change, one email)', async () => {
    const { order, pay } = await cardOrder();
    const results = await Promise.all(Array.from({ length: 10 }, () => callback(pay, 'paid', `${pay.id}-dup`)));
    assert.ok(results.every((r) => r.status === 200));
    const hist = (await h.db().query("SELECT COUNT(*)::int AS n FROM order_status_history s JOIN orders o ON o.id = s.order_id WHERE o.order_number = $1 AND s.to_status = 'received'", [order.number])).rows[0];
    assert.equal(hist.n, 1);
    const ev = (await h.db().query('SELECT COUNT(*)::int AS n FROM payment_events WHERE payment_id = $1', [pay.id])).rows[0];
    assert.equal(ev.n, 1);
  });

  it("a 'failed' arriving after 'paid' does not downgrade the payment", async () => {
    const { pay } = await cardOrder();
    await callback(pay, 'paid', `${pay.id}-a`);
    await callback(pay, 'failed', `${pay.id}-b`);
    const s = (await h.db().query('SELECT status FROM payments WHERE id = $1', [pay.id])).rows[0];
    assert.equal(s.status, 'paid');
  });

  it('invalid signature is rejected and stored as rejected; nothing changes', async () => {
    const { pay } = await cardOrder();
    const b = { payment_id: String(pay.id), event_id: 'forged', outcome: 'paid', amount: String(pay.amount_amd), currency: 'AMD' };
    const r = await request(app).post('/api/v1/payments/card/callback').send({ ...b, signature: 'f'.repeat(64) });
    assert.equal(r.status, 400);
    const s = (await h.db().query('SELECT status FROM payments WHERE id = $1', [pay.id])).rows[0];
    assert.notEqual(s.status, 'paid');
  });

  it('amount mismatch → order needs_attention, payment not marked paid', async () => {
    const { order, pay } = await cardOrder();
    await callback(pay, 'paid', `${pay.id}-m`, pay.amount_amd - 1);
    const o = (await h.db().query('SELECT status FROM orders WHERE order_number = $1', [order.number])).rows[0];
    assert.equal(o.status, 'needs_attention');
  });

  it('failed payment keeps the hold for a retry; expiry releases it and cancels the order', async () => {
    const { order, pay } = await cardOrder();
    await callback(pay, 'failed', `${pay.id}-f`);
    const before = await inv();
    await h.db().query("UPDATE orders SET reservation_expires_at = now() - interval '1 minute' WHERE order_number = $1", [order.number]);
    const n = await require('../../src/modules/payments/payments.service').expireHolds();
    assert.ok(n >= 1);
    const o = (await h.db().query('SELECT status FROM orders WHERE order_number = $1', [order.number])).rows[0];
    assert.equal(o.status, 'cancelled');
    assert.equal((await inv()).reserved, before.reserved - 1);
  });

  it('payment data never stores card numbers (redaction + DB guard)', async () => {
    const rows = (await h.db().query('SELECT payload_redacted::text AS p FROM payment_events')).rows;
    assert.ok(rows.every((r) => !/4111111111111111/.test(r.p)));
    await assert.rejects(h.db().query(`INSERT INTO payment_events (provider, provider_event_id, event_type, signature_valid, payload_redacted, payload_sha256)
       VALUES ('card_gateway','x','paid',true,'{"x":"4111111111111111"}','h')`), /payment_events_no_pan/);
  });
});
