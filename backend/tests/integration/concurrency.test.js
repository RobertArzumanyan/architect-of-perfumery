'use strict';
/** Concurrent checkout and duplicate requests through the real API (Phase 2 §P.2). */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('concurrency', () => {
  let app;
  before(async () => { app = await h.start(); });
  after(h.stop);

  it('25 customers check out the last unit at once → exactly 1 order', async () => {
    const p = await f.product({ stock: 1 });
    const guests = await Promise.all(Array.from({ length: 25 }, async () => {
      const g = f.guest(app);
      await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
      const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
      return { g, hash: q.body.pricingHash };
    }));
    const results = await Promise.all(guests.map(({ g, hash }) => g.call('post', '/api/v1/checkout/orders',
      { pricingHash: hash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'race@test.local', phone: '+37400000000' }, { 'Idempotency-Key': f.uuid() })));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409));
    const inv = (await h.db().query('SELECT on_hand, reserved FROM inventory WHERE variant_id = $1', [p.variantId])).rows[0];
    assert.deepEqual(inv, { on_hand: 1, reserved: 1 });
  });

  it('the same checkout sent 10× with one Idempotency-Key creates one order', async () => {
    const p = await f.product({ stock: 50 });
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
    const key = f.uuid();
    const body = { pricingHash: q.body.pricingHash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'dup@test.local', phone: '+37400000000' };
    const rs = await Promise.all(Array.from({ length: 10 }, () => g.call('post', '/api/v1/checkout/orders', body, { 'Idempotency-Key': key })));
    const created = rs.filter((r) => r.status === 201);
    assert.ok(created.length >= 1);
    assert.equal(new Set(created.map((r) => r.body.order.number)).size, 1);
    const n = (await h.db().query("SELECT COUNT(*)::int AS n FROM orders WHERE email = 'dup@test.local'")).rows[0].n;
    assert.equal(n, 1);
  });

  it('a gift card used by two carts at the same time is debited once', async () => {
    const p = await f.product({ price: 6000, stock: 50 });
    const codeHash = require('../../src/utils/crypto').sha256('TESTCARDCODE0001');
    const gc = (await h.db().query("INSERT INTO gift_cards (code_hash, code_last4, initial_amd, balance_amd) VALUES ($1,'0001',10000,10000) RETURNING id", [codeHash])).rows[0];
    const prep = async () => {
      const g = f.guest(app);
      await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
      await g.call('post', '/api/v1/cart/applied-gift-cards', { code: 'TEST-CARD-CODE-0001' });
      const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
      return { g, hash: q.body.pricingHash };
    };
    const [a, b] = await Promise.all([prep(), prep()]);
    const rs = await Promise.all([a, b].map(({ g, hash }) => g.call('post', '/api/v1/checkout/orders',
      { pricingHash: hash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'gc@test.local', phone: '+37400000000' }, { 'Idempotency-Key': f.uuid() })));
    assert.equal(rs.filter((r) => r.status === 201).length, 1);
    const card = (await h.db().query('SELECT balance_amd FROM gift_cards WHERE id = $1', [gc.id])).rows[0];
    assert.equal(card.balance_amd, 4000);
  });
});
