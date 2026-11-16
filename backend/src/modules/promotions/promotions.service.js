'use strict';
const repo = require('./promotions.repository');

/** Loads the active campaign in the shape the pure engine expects. */
async function loadActive(client, now = new Date()) {
  const p = await repo.active(client, now);
  if (!p) return null;
  const designated = p.gift_selection_rule === 'designated' ? await repo.designatedGifts(client, p.id) : [];
  return {
    id: p.id, version: p.version, buyQty: p.buy_qty, getQty: p.get_qty, repeatable: p.repeatable,
    maxFreePerOrder: p.max_free_per_order, countMode: p.count_mode, giftSelectionRule: p.gift_selection_rule,
    outOfStockBehaviour: p.out_of_stock_behaviour, stackWithPromoCodes: p.stack_with_promo_codes,
    endsAt: p.ends_at,
    designatedGiftVariants: designated.map((d) => ({ variantId: d.variant_id, productId: d.product_id, price: d.price_amd, sort: d.sort })),
  };
}

async function activePublicSummary(locale) {
  const p = await repo.active(null);
  if (!p) return null;
  const t = await repo.translation(null, p.id, locale);
  return {
    id: p.id, buyQty: p.buy_qty, getQty: p.get_qty, startsAt: p.starts_at, endsAt: p.ends_at,
    title: t?.title || null, bannerLocked: t?.banner_text_locked || null,
    bannerUnlocked: t?.banner_text_unlocked || null, terms: t?.terms_text || null,
  };
}

module.exports = { loadActive, activePublicSummary, eligibleVariantIds: repo.eligibleVariantIds };
