'use strict';
/** Buy 5 Get 1 through the API: cart display, order records, recalculation and tampering. */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('Buy 5 Get 1', () => {
  let app; let A; let B; let X;
  before(async () => {
    app = await h.start();
    A = await f.product({ price: 30000, stock: 50, name: 'A' });
    B = await f.product({ price: 25000, stock: 50, name: 'B' });
    X = await f.product({ price: 9000, stock: 50, name: 'Not eligible' });
    await f.promotion({ productIds: [A.productId, B.productId] });
  });
  after(h.stop);

  it('4 eligible → no gift, progress says 1 more; 5th unit adds a free gift automatically', async () => {
    const g = f.guest(app);
    let r = await g.call('post', '/api/v1/cart/items', { variantId: A.variantId, quantity: 4 });
    assert.equal(r.body.gifts.length, 0);
    assert.equal(r.body.promotion.progress.nextGiftIn, 1);
    r = await g.call('post', '/api/v1/cart/items', { variantId: B.variantId, quantity: 1 });
    assert.equal(r.body.gifts.length, 1);
    assert.equal(r.body.gifts[0].variantId, B.variantId, 'cheapest in group');
    assert.equal(r.body.gifts[0].lineTotal, 0);
    assert.equal(r.body.totals.promoGiftDiscount, 25000);
    assert.equal(r.body.totals.total, 4 * 30000 + 25000); // paid lines only (pickup = 0 delivery)
  });

  it('ineligible items are never counted or discounted', async () => {
    const g = f.guest(app);
    const r = await g.call('post', '/api/v1/cart/items', { variantId: X.variantId, quantity: 10 });
    assert.equal(r.body.gifts.length, 0);
    assert.equal(r.body.promotion.progress.eligibleUnits, 0);
  });

  it('reducing quantity below the threshold removes the gift', async () => {
    const g = f.guest(app);
    const add = await g.call('post', '/api/v1/cart/items', { variantId: A.variantId, quantity: 5 });
    assert.equal(add.body.gifts.length, 1);
    const itemId = add.body.lines[0].itemId;
    const r = await g.call('patch', `/api/v1/cart/items/${itemId}`, { quantity: 4 });
    assert.equal(r.body.gifts.length, 0);
  });

  it('10 eligible → 2 gifts; the order records which perfume was free', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: A.variantId, quantity: 10 });
    const res = await f.placeOrder(g);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const items = (await h.db().query(`SELECT variant_id, is_promo_gift, unit_price_amd, discount_amd, line_total_amd, promo_group_index
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.order_number = $1 ORDER BY is_promo_gift, promo_group_index`, [res.body.order.number])).rows;
    const gifts = items.filter((i) => i.is_promo_gift);
    assert.equal(gifts.length, 2);
    assert.ok(gifts.every((x) => x.variant_id === A.variantId && x.discount_amd === 30000 && x.line_total_amd === 0));
    assert.deepEqual(gifts.map((x) => x.promo_group_index), [1, 2]);
    const reserved = (await h.db().query("SELECT SUM(quantity)::int AS q FROM inventory_reservations r JOIN orders o ON o.id = r.order_id WHERE o.order_number = $1 AND r.is_promo_gift", [res.body.order.number])).rows[0];
    assert.equal(reserved.q, 2, 'gift units hold stock too');
  });

  it('client-sent gift flags / prices are ignored', async () => {
    const g = f.guest(app);
    const r = await g.call('post', '/api/v1/cart/items', { variantId: A.variantId, quantity: 1, isGift: true, unitPrice: 0, discount: 30000 });
    assert.equal(r.body.totals.total, 30000);
    assert.equal(r.body.gifts.length, 0);
  });

  it('campaign disabled between quote and order → 409 PRICING_CHANGED', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: A.variantId, quantity: 5 });
    const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
    assert.equal(q.body.gifts.length, 1);
    await h.db().query('UPDATE promotions SET is_enabled = false');
    const res = await g.call('post', '/api/v1/checkout/orders', { pricingHash: q.body.pricingHash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'p@test.local', phone: '+37400000000' }, { 'Idempotency-Key': f.uuid() });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'PRICING_CHANGED');
    await h.db().query('UPDATE promotions SET is_enabled = true');
  });
});
