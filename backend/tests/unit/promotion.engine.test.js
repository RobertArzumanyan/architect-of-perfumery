'use strict';
/** Phase 2 §G.10 worked examples + determinism/edge cases for the Buy 5 Get 1 engine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeGifts } = require('../../src/modules/pricing/promotion.engine');

// A = Perfume 01 50 ml (v1, 30 000), C = Perfume 01 100 ml (v2, 45 000), B = Perfume 02 50 ml (v3, 25 000)
const A = { variantId: 1, productId: 1, unitPrice: 30000, eligible: true };
const C = { variantId: 2, productId: 1, unitPrice: 45000, eligible: true };
const B = { variantId: 3, productId: 2, unitPrice: 25000, eligible: true };
const line = (p, quantity) => ({ ...p, quantity });
const plenty = () => new Map([[1, 100], [2, 100], [3, 100], [9, 100]]);
const promo = (over = {}) => ({
  id: 1, version: 1, buyQty: 5, getQty: 1, repeatable: true, maxFreePerOrder: null,
  countMode: 'units', giftSelectionRule: 'cheapest_in_group', outOfStockBehaviour: 'no_gift',
  designatedGiftVariants: [], ...over,
});
const giftIds = (r) => r.gifts.map((g) => g.variantId);

test('G.10 row 1: A×5 → 1 gift A', () => {
  const r = computeGifts([line(A, 5)], promo(), plenty());
  assert.deepEqual(giftIds(r), [1]);
  assert.equal(r.progress.groups, 1);
});

test('G.10 row 2: C×2, A×2, B×1 → gift B (cheapest in group)', () => {
  const r = computeGifts([line(C, 2), line(A, 2), line(B, 1)], promo(), plenty());
  assert.deepEqual(giftIds(r), [3]);
});

test('G.10 row 3: C×3, A×4, B×3 → g1 = A, g2 = B (cheapest_in_group)', () => {
  const r = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo(), plenty());
  assert.deepEqual(r.gifts.map((g) => [g.groupIndex, g.variantId]), [[1, 1], [2, 3]]);
});

test('G.10 row 3: cheapest_in_cart → B, B', () => {
  const r = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo({ giftSelectionRule: 'cheapest_in_cart' }), plenty());
  assert.deepEqual(giftIds(r), [3, 3]);
});

test('G.10 row 4: B out of stock after paid demand, no_gift → g1 = A, g2 unavailable', () => {
  const stock = plenty(); stock.set(3, 3); // exactly the paid demand
  const r = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo(), stock);
  assert.deepEqual(giftIds(r), [1]);
  assert.deepEqual(r.unavailable, [{ groupIndex: 2, unitIndex: 1 }]);
  const r2 = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo({ giftSelectionRule: 'cheapest_in_cart' }), stock);
  assert.deepEqual(giftIds(r2), []);
  assert.equal(r2.unavailable.length, 2);
});

test('G.10 row 5: same with substitute → A, A for both rules', () => {
  const stock = plenty(); stock.set(3, 3);
  const r = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo({ outOfStockBehaviour: 'substitute' }), stock);
  assert.deepEqual(giftIds(r), [1, 1]);
  const r2 = computeGifts([line(C, 3), line(A, 4), line(B, 3)], promo({ outOfStockBehaviour: 'substitute', giftSelectionRule: 'cheapest_in_cart' }), stock);
  assert.deepEqual(giftIds(r2), [1, 1]);
});

test('G.10 row 6: remove one A from the 10-unit cart → 1 group; in_group A, in_cart B', () => {
  const lines = [line(C, 3), line(A, 3), line(B, 3)];
  assert.deepEqual(giftIds(computeGifts(lines, promo(), plenty())), [1]);
  assert.deepEqual(giftIds(computeGifts(lines, promo({ giftSelectionRule: 'cheapest_in_cart' }), plenty())), [3]);
});

test('G.10 row 7: A×4 + ineligible items → no gift, banner says 1 more', () => {
  const inel = { variantId: 9, productId: 9, unitPrice: 1000, eligible: false };
  const r = computeGifts([line(A, 4), line(inel, 3)], promo(), plenty());
  assert.deepEqual(r.gifts, []);
  assert.equal(r.progress.nextGiftIn, 1);
  assert.equal(r.progress.eligibleUnits, 4);
});

test('determinism: 20 random insertion orders give identical output', () => {
  const base = [line(C, 3), line(A, 4), line(B, 3)];
  const expected = JSON.stringify(computeGifts(base, promo(), plenty()));
  for (let i = 0; i < 20; i += 1) {
    const shuffled = base.slice().sort(() => Math.random() - 0.5);
    assert.equal(JSON.stringify(computeGifts(shuffled, promo(), plenty())), expected);
  }
});

test('repeatable=false caps at one gift; maxFreePerOrder caps', () => {
  assert.equal(computeGifts([line(A, 12)], promo({ repeatable: false }), plenty()).gifts.length, 1);
  assert.equal(computeGifts([line(A, 20)], promo({ maxFreePerOrder: 2 }), plenty()).gifts.length, 2);
  assert.equal(computeGifts([line(A, 20)], promo({ maxFreePerOrder: 2 }), plenty()).progress.nextGiftIn, null);
});

test('distinct_products mode counts products, not units', () => {
  const r = computeGifts([line(A, 5), line(B, 5)], promo({ countMode: 'distinct_products' }), plenty());
  assert.equal(r.progress.eligibleUnits, 2);
  assert.equal(r.gifts.length, 0);
});

test('get_qty = 2 gives two gifts per group', () => {
  const r = computeGifts([line(A, 5)], promo({ getQty: 2 }), plenty());
  assert.deepEqual(r.gifts.map((g) => [g.groupIndex, g.unitIndex]), [[1, 1], [1, 2]]);
});

test('designated gift list honours sort then id, and stock', () => {
  const designated = [{ variantId: 3, productId: 2, price: 25000, sort: 2 }, { variantId: 2, productId: 1, price: 45000, sort: 1 }];
  const p = promo({ giftSelectionRule: 'designated', designatedGiftVariants: designated, outOfStockBehaviour: 'substitute' });
  assert.deepEqual(giftIds(computeGifts([line(A, 5)], p, plenty())), [2]);
  const stock = plenty(); stock.set(2, 0);
  assert.deepEqual(giftIds(computeGifts([line(A, 5)], p, stock)), [3]);
});

test('paid demand beyond stock: line flagged, earns no gift', () => {
  const stock = plenty(); stock.set(1, 3);
  const r = computeGifts([line(A, 5)], promo(), stock);
  assert.deepEqual(r.insufficientPaid, [1]);
  assert.equal(r.gifts.length, 0);
});

test('a gift never consumes stock that the paid lines need', () => {
  const stock = plenty(); stock.set(1, 5); // exactly the 5 paid A units
  const r = computeGifts([line(A, 5)], promo(), stock);
  assert.deepEqual(r.gifts, []);
  assert.equal(r.unavailable.length, 1);
});

test('no active promotion → no gifts, no progress', () => {
  const r = computeGifts([line(A, 10)], null, plenty());
  assert.deepEqual(r.gifts, []);
  assert.equal(r.progress, null);
});
