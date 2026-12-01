'use strict';
/**
 * computeCart — the ONLY place money is calculated (Phase 2 §G.1). Used by GET /cart,
 * POST /checkout/quote and, inside the order transaction with locked inventory, by order creation.
 *
 * Client input is limited to: paid lines (variant + quantity + gift wrap), gift-card purchase
 * lines, an applied promo code, applied gift cards and a delivery method. Everything else —
 * prices, eligibility, gifts, discounts, delivery fees — is resolved from the database here.
 */
const crypto = require('crypto');
const { many, one } = require('../../database/db');
const engine = require('./promotion.engine');
const promotions = require('../promotions/promotions.service');
const inventory = require('../inventory/inventory.service');
const rules = require('../../services/businessRules');

async function loadVariants(client, variantIds, locale) {
  if (!variantIds.length) return new Map();
  const rows = await many(client, `
    SELECT v.id, v.product_id, v.volume_ml, v.price_amd, v.compare_at_price_amd, v.is_active,
           p.status AS product_status, p.slug, p.is_placeholder,
           COALESCE(t.name, te.name) AS name,
           (SELECT m.url FROM product_images pi JOIN media m ON m.id = pi.media_id
             WHERE pi.product_id = p.id ORDER BY pi.sort, pi.id LIMIT 1) AS image_url
      FROM product_variants v JOIN products p ON p.id = v.product_id
      LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $2
      LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
     WHERE v.id = ANY($1)`, [variantIds, locale]);
  return new Map(rows.map((r) => [r.id, r]));
}

async function loadGiftWrap(client, ids, christmasMode) {
  if (!ids.length) return new Map();
  const rows = await many(client, `SELECT id, price_amd, theme, is_active FROM gift_wrap_options WHERE id = ANY($1)`, [ids]);
  return new Map(rows.map((r) => [r.id, { ...r, usable: r.is_active && (r.theme === 'any' || christmasMode) }]));
}

/** Validates a promo code against the computed merchandise base. Returns { discount, issue }. */
async function evaluatePromoCode(client, promoCodeId, { base, userId, email, giftsEarned, promo }) {
  if (!promoCodeId) return { discount: 0, issue: null, code: null };
  const pc = await one(client, 'SELECT * FROM promo_codes WHERE id = $1', [promoCodeId]);
  const now = new Date();
  const fail = (issue) => ({ discount: 0, issue, code: pc ? pc.code : null });
  if (!pc || !pc.is_active) return fail('PROMO_CODE_INVALID');
  if (pc.starts_at && new Date(pc.starts_at) > now) return fail('PROMO_CODE_NOT_STARTED');
  if (pc.ends_at && new Date(pc.ends_at) <= now) return fail('PROMO_CODE_EXPIRED');
  if (pc.usage_limit != null && pc.times_used >= pc.usage_limit) return fail('PROMO_CODE_EXHAUSTED');
  if (pc.min_order_amd != null && base < pc.min_order_amd) return fail('PROMO_CODE_MIN_ORDER');
  if (promo && giftsEarned > 0 && !promo.stackWithPromoCodes) return fail('PROMO_CODE_NOT_STACKABLE'); // D04
  if (pc.per_user_limit != null && (userId || email)) {
    const used = await one(client, `SELECT COUNT(*)::int AS n FROM promo_code_redemptions r
       WHERE r.promo_code_id = $1 AND r.status <> 'released' AND (r.user_id = $2 OR r.email = $3)`, [pc.id, userId, email]);
    if (used.n >= pc.per_user_limit) return fail('PROMO_CODE_USER_LIMIT');
  }
  const discount = pc.discount_type === 'percent' ? Math.floor((base * pc.value) / 100) : Math.min(pc.value, base);
  return { discount, issue: null, code: pc.code };
}

async function loadAppliedGiftCards(client, giftCardIds) {
  if (!giftCardIds.length) return [];
  return many(client, `SELECT id, code_last4, balance_amd, status, expires_at FROM gift_cards WHERE id = ANY($1) ORDER BY id`, [giftCardIds]);
}

function canonicalHash(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

/**
 * @param client  pg client (transaction) or null
 * @param input   { lines:[{variantId, quantity, giftWrapOptionId}], giftCardItems:[{id?, designId, amount, ...}],
 *                  promoCodeId, giftCardIds:[], deliveryMethodId, userId, email, locale, christmasMode }
 * @param opts    { lockInventory: boolean } — true only inside the order transaction (T3)
 */
async function computeCart(client, input, opts = {}) {
  const locale = ['hy', 'ru'].includes(input.locale) ? input.locale : 'en';
  const issues = [];
  const lines = input.lines || [];
  const variantIds = lines.map((l) => l.variantId);

  const variants = await loadVariants(client, variantIds, locale);
  const promo = await promotions.loadActive(client);
  const giftCandidateIds = promo ? promo.designatedGiftVariants.map((d) => d.variantId) : [];
  const allIds = [...new Set([...variantIds, ...giftCandidateIds])];
  const available = opts.lockInventory
    ? await inventory.lockAvailability(client, allIds)
    : await inventory.readAvailability(client, allIds);
  const eligible = promo ? await promotions.eligibleVariantIds(client, promo.id, variantIds) : new Set();
  const wraps = await loadGiftWrap(client, [...new Set(lines.map((l) => l.giftWrapOptionId).filter(Boolean))], input.christmasMode);
  const wrapPer = await rules.get('giftwrap.charge_per', 'unit'); // D10

  // Paid lines (unavailable products are reported, never priced).
  const paid = [];
  for (const l of lines) {
    const v = variants.get(l.variantId);
    if (!v || !v.is_active || v.product_status !== 'active') { issues.push({ code: 'PRODUCT_UNAVAILABLE', variantId: l.variantId }); continue; }
    // A product without an approved price (0 ֏, e.g. a placeholder) can never be sold for free.
    if (!(v.price_amd > 0)) { issues.push({ code: 'PRICE_NOT_SET', variantId: l.variantId }); continue; }
    let wrapAmd = 0;
    if (l.giftWrapOptionId) {
      const w = wraps.get(l.giftWrapOptionId);
      if (!w || !w.usable) issues.push({ code: 'GIFT_WRAP_UNAVAILABLE', variantId: l.variantId });
      else wrapAmd = wrapPer === 'line' ? w.price_amd : w.price_amd * l.quantity;
    }
    paid.push({
      variantId: v.id, productId: v.product_id, quantity: l.quantity, unitPrice: v.price_amd,
      eligible: eligible.has(v.id), giftWrapOptionId: l.giftWrapOptionId || null, giftWrapAmd: wrapAmd,
      name: v.name, slug: v.slug, volumeMl: v.volume_ml, imageUrl: v.image_url, isPlaceholder: v.is_placeholder,
      compareAtPrice: v.compare_at_price_amd,
    });
  }

  const g = engine.computeGifts(paid, promo, available);
  for (const variantId of g.insufficientPaid) issues.push({ code: 'INSUFFICIENT_STOCK', variantId, available: available.get(variantId) ?? 0 });
  for (const u of g.unavailable) issues.push({ code: 'GIFT_UNAVAILABLE', groupIndex: u.groupIndex });

  // Gift lines need display data for variants that may not be in the paid lines (designated gifts).
  const missing = g.gifts.map((x) => x.variantId).filter((id) => !variants.has(id));
  if (missing.length) for (const [k, v] of await loadVariants(client, missing, locale)) variants.set(k, v);
  const gifts = g.gifts.map((x) => {
    const v = variants.get(x.variantId);
    return {
      variantId: x.variantId, productId: x.productId, groupIndex: x.groupIndex, unitIndex: x.unitIndex,
      quantity: 1, unitPrice: x.unitPrice, discount: x.unitPrice, lineTotal: 0,
      name: v.name, slug: v.slug, volumeMl: v.volume_ml, imageUrl: v.image_url, isPlaceholder: v.is_placeholder,
    };
  });

  // Gift-card purchase lines (no variant; never eligible for 5+1 — D30 proposal).
  const giftCardLines = (input.giftCardItems || []).map((c) => ({ ...c, lineTotal: c.amount }));

  const merchandise = paid.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const giftValue = gifts.reduce((s, x) => s + x.unitPrice, 0);
  const giftCardSum = giftCardLines.reduce((s, c) => s + c.amount, 0);
  const giftWrap = paid.reduce((s, l) => s + l.giftWrapAmd, 0);

  // Promo code base: paid perfume lines; gift-card lines only if D30 allows.
  const codesOnGiftCards = await rules.get('giftcards.purchases_accept_promo_codes', false);
  const codeBase = merchandise + (codesOnGiftCards ? giftCardSum : 0);
  const pc = await evaluatePromoCode(client, input.promoCodeId, { base: codeBase, userId: input.userId, email: input.email, giftsEarned: gifts.length, promo });
  if (pc.issue) issues.push({ code: pc.issue });

  // Delivery: none for gift-card-only carts; free above the method's threshold (D09 values).
  let delivery = 0;
  let deliveryMethod = null;
  const needsDelivery = paid.length > 0;
  if (needsDelivery && input.deliveryMethodId) {
    deliveryMethod = await one(client, 'SELECT id, key, price_amd, free_from_amd, requires_address, is_active FROM delivery_methods WHERE id = $1', [input.deliveryMethodId]);
    if (!deliveryMethod || !deliveryMethod.is_active) { issues.push({ code: 'DELIVERY_METHOD_UNAVAILABLE' }); deliveryMethod = null; }
    else {
      const afterDiscounts = merchandise - pc.discount;
      delivery = deliveryMethod.free_from_amd != null && afterDiscounts >= deliveryMethod.free_from_amd ? 0 : deliveryMethod.price_amd;
    }
  }

  const subtotal = merchandise + giftValue + giftCardSum;
  const beforeGiftCards = subtotal - giftValue - pc.discount + giftWrap + delivery;

  // Gift cards as payment, oldest-applied first; optionally not on gift-card purchases (D30).
  const gcPaysGiftCards = await rules.get('giftcards.purchasable_with_gift_card', false);
  let coverable = gcPaysGiftCards ? beforeGiftCards : beforeGiftCards - giftCardSum;
  coverable = Math.max(0, coverable);
  const appliedGiftCards = [];
  for (const card of await loadAppliedGiftCards(client, input.giftCardIds || [])) {
    if (card.status !== 'active' || (card.expires_at && new Date(card.expires_at) <= new Date())) { issues.push({ code: 'GIFT_CARD_INACTIVE', last4: card.code_last4 }); continue; }
    const use = Math.min(card.balance_amd, coverable);
    if (use > 0) { appliedGiftCards.push({ id: card.id, last4: card.code_last4, amount: use, balance: card.balance_amd }); coverable -= use; }
  }
  const giftCardApplied = appliedGiftCards.reduce((s, c) => s + c.amount, 0);
  const total = beforeGiftCards - giftCardApplied;

  const totals = {
    subtotal, promoGiftDiscount: giftValue, promoCodeDiscount: pc.discount,
    giftWrap, delivery, giftCardApplied, total,
  };
  const pricingHash = canonicalHash({
    paid: paid.map((l) => [l.variantId, l.quantity, l.unitPrice, l.giftWrapOptionId, l.giftWrapAmd]),
    gifts: gifts.map((x) => [x.variantId, x.groupIndex, x.unitIndex, x.unitPrice]),
    giftCards: giftCardLines.map((c) => [c.designId, c.amount]),
    applied: appliedGiftCards.map((c) => [c.id, c.amount]),
    code: [input.promoCodeId || null, pc.discount], delivery: [deliveryMethod?.id || null, delivery],
    promo: promo ? [promo.id, promo.version] : null, totals,
  });

  return {
    currency: 'AMD',
    lines: paid.map(({ eligible: el, ...l }) => ({ ...l, promoEligible: el, lineTotal: l.unitPrice * l.quantity })),
    gifts, giftCardLines, appliedGiftCards,
    promoCode: input.promoCodeId ? { code: pc.code, discount: pc.discount, valid: !pc.issue } : null,
    promotion: promo ? { id: promo.id, version: promo.version, buyQty: promo.buyQty, getQty: promo.getQty, progress: g.progress, endsAt: promo.endsAt } : null,
    delivery: deliveryMethod ? { methodId: deliveryMethod.id, key: deliveryMethod.key, amount: delivery, requiresAddress: deliveryMethod.requires_address } : null,
    needsDelivery,
    totals, issues, pricingHash,
  };
}

module.exports = { computeCart };
