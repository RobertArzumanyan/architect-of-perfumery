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
});
