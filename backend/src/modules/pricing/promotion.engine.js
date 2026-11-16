'use strict';
/**
 * Buy-X-Get-Y (Buy 5 Get 1) gift computation — Phase 2 Revision 2, section G.
 * PURE FUNCTION: no I/O, fully deterministic, unit-tested with the G.10 fixtures.
 *
 * Inputs
 *   paidLines: [{ variantId, productId, quantity, unitPrice, eligible }]
 *              (prices and eligibility already resolved from the database — never from the client)
 *   promo:     { id, version, buyQty, getQty, repeatable, maxFreePerOrder, countMode,
 *                giftSelectionRule, outOfStockBehaviour, designatedGiftVariants: [{variantId, price, sort}] }
 *   available: Map<variantId, number>   on_hand − reserved (locked rows at order creation)
 *
 * Output
 *   { gifts: [{ groupIndex, unitIndex, variantId, productId, unitPrice }],
 *     unavailable: [{ groupIndex, unitIndex }],
 *     insufficientPaid: [variantId], progress: { eligibleUnits, groups, nextGiftIn, buyQty } }
 */

const byPriceDescThenId = (a, b) => b.unitPrice - a.unitPrice || a.variantId - b.variantId;
const byPriceAscThenId = (a, b) => a.unitPrice - b.unitPrice || a.variantId - b.variantId;

function distinctVariants(units) {
  const seen = new Map();
  for (const u of units) if (!seen.has(u.variantId)) seen.set(u.variantId, u);
  return [...seen.values()];
}

function computeGifts(paidLines, promo, available) {
  const result = { gifts: [], unavailable: [], insufficientPaid: [], progress: null };

  // Paid demand per variant; paid lines always win over gifts (G.1 #4).
  const paidDemand = new Map();
  for (const l of paidLines) paidDemand.set(l.variantId, (paidDemand.get(l.variantId) || 0) + l.quantity);
  for (const [variantId, qty] of paidDemand) {
    if ((available.get(variantId) ?? 0) < qty) result.insufficientPaid.push(variantId);
  }
  result.insufficientPaid.sort((a, b) => a - b);

  if (!promo) {
    result.progress = null;
    return result;
  }

  // Step 2 — eligible units in canonical order (G.4).
  let units = [];
  for (const l of paidLines) {
    if (!l.eligible) continue;
    // Unsatisfiable paid lines never earn gifts (G.7).
    if (result.insufficientPaid.includes(l.variantId)) continue;
    for (let i = 0; i < l.quantity; i += 1) {
      units.push({ variantId: l.variantId, productId: l.productId, unitPrice: l.unitPrice });
    }
  }
  if (promo.countMode === 'distinct_products') {
    const cheapestPerProduct = new Map();
    for (const u of units) {
      const cur = cheapestPerProduct.get(u.productId);
      if (!cur || byPriceAscThenId(u, cur) < 0) cheapestPerProduct.set(u.productId, u);
    }
    units = [...cheapestPerProduct.values()];
  }
  units.sort(byPriceDescThenId);

  // Step 3 — groups (G.5).
  let groups = Math.floor(units.length / promo.buyQty);
  if (!promo.repeatable) groups = Math.min(groups, 1);
  if (promo.maxFreePerOrder) groups = Math.min(groups, promo.maxFreePerOrder);
  const rem = units.length % promo.buyQty;
  result.progress = {
    buyQty: promo.buyQty,
    eligibleUnits: units.length,
    groups,
    nextGiftIn: (!promo.repeatable && groups >= 1) || (promo.maxFreePerOrder && groups >= promo.maxFreePerOrder)
      ? null
      : promo.buyQty - rem,
  };

  // Step 4 — candidate lists (G.6).
  const allDistinctAsc = distinctVariants([...units].sort(byPriceAscThenId));
  const designated = (promo.designatedGiftVariants || [])
    .slice()
    .sort((a, b) => a.sort - b.sort || a.variantId - b.variantId)
    .map((d) => ({ variantId: d.variantId, productId: d.productId, unitPrice: d.price }));

  function candidatesFor(groupUnits) {
    let base;
    if (promo.giftSelectionRule === 'cheapest_in_group') base = distinctVariants([...groupUnits].sort(byPriceAscThenId));
    else if (promo.giftSelectionRule === 'cheapest_in_cart') base = allDistinctAsc;
    else base = designated;

    if (promo.outOfStockBehaviour !== 'substitute') return base.slice(0, 1);
    const seen = new Set(base.map((c) => c.variantId));
    const extra = promo.giftSelectionRule === 'designated'
      ? []
      : allDistinctAsc.filter((c) => !seen.has(c.variantId));
    return [...base, ...extra];
  }

  // Step 5 — stock-aware allocation (G.7).
  const giftAlloc = new Map();
  const free = (variantId) =>
    (available.get(variantId) ?? 0) - (paidDemand.get(variantId) || 0) - (giftAlloc.get(variantId) || 0);

  for (let k = 1; k <= groups; k += 1) {
    const groupUnits = units.slice((k - 1) * promo.buyQty, k * promo.buyQty);
    const candidates = candidatesFor(groupUnits);
    for (let i = 1; i <= promo.getQty; i += 1) {
      const chosen = candidates.find((c) => free(c.variantId) >= 1);
      if (chosen) {
        giftAlloc.set(chosen.variantId, (giftAlloc.get(chosen.variantId) || 0) + 1);
        result.gifts.push({ groupIndex: k, unitIndex: i, variantId: chosen.variantId, productId: chosen.productId, unitPrice: chosen.unitPrice });
      } else {
        result.unavailable.push({ groupIndex: k, unitIndex: i });
      }
    }
  }
  return result;
}

module.exports = { computeGifts };
