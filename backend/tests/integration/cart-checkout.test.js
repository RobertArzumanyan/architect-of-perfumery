'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('cart → order → stock', () => {
  let app; let p;
  before(async () => { app = await h.start(); p = await f.product({ price: 30000, stock: 5 }); });
  after(h.stop);

  it('adds to a guest cart; prices come from the server', async () => {
    const g = f.guest(app);
    const r = await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 2, price: 1 /* ignored */ });
    assert.equal(r.status, 200);
    assert.equal(r.body.totals.subtotal, 60000);
    assert.ok(g.token(), 'guest cart token issued');
  });

  it('COD order holds stock (reserved), clears the cart, records the order', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 2 });
    const res = await f.placeOrder(g, { paymentMethod: 'cod' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.status, 'received');
    const inv = (await h.db().query('SELECT on_hand, reserved FROM inventory WHERE variant_id = $1', [p.variantId])).rows[0];
    assert.deepEqual(inv, { on_hand: 5, reserved: 2 });
    const cart = await g.call('get', '/api/v1/cart');
    assert.equal(cart.body.itemCount, 0);
  });

  it('quantity above available stock → 409 OUT_OF_STOCK at checkout', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 4 }); // only 3 available now
    const res = await f.placeOrder(g);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'OUT_OF_STOCK');
  });

  it('stale pricingHash → 409 PRICING_CHANGED with a new quote; nothing held', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
    await h.db().query('UPDATE product_variants SET price_amd = 31000 WHERE id = $1', [p.variantId]);
    const res = await g.call('post', '/api/v1/checkout/orders', { pricingHash: q.body.pricingHash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'x@test.local', phone: '+37400000000' }, { 'Idempotency-Key': f.uuid() });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'PRICING_CHANGED');
    assert.ok(res.body.error.details.quote.pricingHash);
    const inv = (await h.db().query('SELECT reserved FROM inventory WHERE variant_id = $1', [p.variantId])).rows[0];
    assert.equal(inv.reserved, 2, 'no additional hold');
    await h.db().query('UPDATE product_variants SET price_amd = 30000 WHERE id = $1', [p.variantId]);
  });

  it('missing Idempotency-Key → 400', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const res = await g.call('post', '/api/v1/checkout/orders', { pricingHash: 'x'.repeat(64), paymentMethod: 'cod', email: 'x@test.local', phone: '+37400000000' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'IDEMPOTENCY_KEY_REQUIRED');
  });
});
