'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('gift cards: purchase → issue once → redeem', () => {
  let app;
  before(async () => { app = await h.start(); await f.mockGateway(app); });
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
    // pay on the (mock) bank page, then the same payment is confirmed again by repeated verifications
    await f.mockBank(app, res.body.paymentAction.url, 'pay');
    const pay = (await h.db().query('SELECT p.id, p.payment_ref FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1', [res.body.order.number])).rows[0];
    const lifecycle = require('../../src/modules/payments/lifecycle.service');
    await Promise.all([1, 2, 3].map(() => lifecycle.verifyPayment(pay.id, { force: true })));
    await Promise.all([1, 2, 3].map(() => request(app).get(`/api/v1/payments/return/${pay.payment_ref}`)));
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

  // QA "gift card issue": invalid / expired / depleted feedback, removal, retries and cancellation
  const insertCard = async (code, balance, extra = '') => {
    const hash = require('../../src/utils/crypto').sha256(code);
    await h.db().query(`INSERT INTO gift_cards (code_hash, code_last4, initial_amd, balance_amd${extra ? ', expires_at' : ''}) VALUES ($1, $2, $3, $3${extra ? `, ${extra}` : ''})`, [hash, code.slice(-4), balance || 5000]);
    if (balance === 0) await h.db().query('UPDATE gift_cards SET balance_amd = 0 WHERE code_hash = $1', [hash]);
    return hash;
  };

  it('invalid, expired and depleted cards get clear errors; removing a card restores the total', async () => {
    const p = await f.product({ price: 12000, stock: 10 });
    await insertCard('EXPDEXPDEXPDEXPD', 5000, "now() - interval '1 day'");
    await insertCard('ZEROZEROZEROZERO', 0);
    await insertCard('GOODGOODGOODGOOD', 5000);
    const g = f.guest(app);
    const base = await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const before = base.body.totals.total;
    for (const [code, err] of [['NOPENOPENOPENOPE', 'GIFT_CARD_INVALID'], ['EXPDEXPDEXPDEXPD', 'GIFT_CARD_INACTIVE'], ['ZEROZEROZEROZERO', 'GIFT_CARD_EMPTY']]) {
      const r = await g.call('post', '/api/v1/cart/applied-gift-cards', { code });
      assert.equal(r.status, 400, code); assert.equal(r.body.error.code, err);
    }
    const ok = await g.call('post', '/api/v1/cart/applied-gift-cards', { code: 'good-good-good-good' });
    assert.equal(ok.body.totals.giftCardApplied, 5000); assert.equal(ok.body.totals.total, before - 5000);
    // the checkout quote (with delivery) reflects the card too
    const q = await g.get('/api/v1/checkout/quote?deliveryMethodId=2');
    assert.equal(q.body.totals.giftCardApplied, 5000);
    const removed = await g.call('delete', `/api/v1/cart/applied-gift-cards/${ok.body.appliedGiftCards[0].id}`);
    assert.equal(removed.body.totals.giftCardApplied, 0); assert.equal(removed.body.totals.total, before);
  });

  it('a repeated checkout submission deducts once; cancelling the order returns the balance', async () => {
    const p = await f.product({ price: 10000, stock: 10 });
    const hash = await insertCard('TWICETWICETWICE1', 4000);
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    await g.call('post', '/api/v1/cart/applied-gift-cards', { code: 'TWICETWICETWICE1' });
    const key = f.uuid();
    const [a, b] = await Promise.all([f.placeOrder(g, { key }), f.placeOrder(g, { key })]);
    const okOnes = [a, b].filter((r) => r.status === 201);
    assert.ok(okOnes.length >= 1, JSON.stringify([a.status, b.status, a.body, b.body]));
    const again = await f.placeOrder(g, { key }); // replay after completion
    const numbers = new Set([...okOnes, again].filter((r) => r.status === 201).map((r) => r.body.order.number));
    assert.equal(numbers.size, 1, 'one order');
    const bal = async () => (await h.db().query('SELECT balance_amd FROM gift_cards WHERE code_hash = $1', [hash])).rows[0].balance_amd;
    assert.equal(await bal(), 0, 'deducted once (4 000 of 4 000)');
    const holds = await h.db().query("SELECT count(*)::int AS n FROM gift_card_transactions t JOIN gift_cards g ON g.id = t.gift_card_id WHERE g.code_hash = $1 AND reason = 'hold'", [hash]);
    assert.equal(holds.rows[0].n, 1);
    const admin = await f.client(app, await f.userWithRole('administrator'));
    const [o] = (await h.db().query('SELECT id FROM orders WHERE order_number = $1', [[...numbers][0]])).rows;
    const c = await admin.patch(`/api/v1/admin/orders/${o.id}/status`).send({ status: 'cancelled' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(await bal(), 4000, 'released on cancellation');
    await admin.patch(`/api/v1/admin/orders/${o.id}/status`).send({ status: 'cancelled' });
    assert.equal(await bal(), 4000, 'release is idempotent');
  });
});
