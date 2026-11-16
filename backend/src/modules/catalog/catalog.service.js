'use strict';
const repo = require('./catalog.repository');
const promotions = require('../promotions/promotions.service');
const settingsRepo = require('../settings/settings.repository');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');

/** D01: placeholder products are hidden once launch mode is on (if the rule says so). */
async function visibility() {
  const s = await settingsRepo.get(null);
  const hide = s.launch_mode && (await rules.get('catalog.hide_placeholders_in_launch_mode', true));
  return { includePlaceholders: !hide };
}

async function enrich(rows, locale, userId) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [variants, images, wish, promo] = await Promise.all([
    repo.variantsFor(ids), repo.imagesFor(ids, locale), repo.wishlistedSet(userId, ids), promotions.loadActive(null),
  ]);
  const eligible = promo ? await promotions.eligibleVariantIds(null, promo.id, variants.map((v) => v.id)) : new Set();
  return rows.map((r) => {
    const vs = variants.filter((v) => v.product_id === r.id);
    return {
      id: r.id, slug: r.slug, name: r.name, subtitle: r.subtitle, cardText: r.card_text || null,
      priceFrom: r.min_price, priceTo: r.max_price,
      tags: { new: r.is_new, bestseller: r.is_bestseller, gift: r.is_gift_suggestion },
      isPlaceholder: r.is_placeholder,
      images: images.filter((i) => i.product_id === r.id).map((i) => ({ url: i.url, width: i.width, height: i.height, alt: i.alt, isPlaceholder: i.is_placeholder })),
      variants: vs.map((v) => ({
        id: v.id, volumeMl: v.volume_ml, price: v.price_amd, compareAtPrice: v.compare_at_price_amd,
        inStock: v.available > 0, promoEligible: eligible.has(v.id),
      })),
      inStock: vs.some((v) => v.available > 0),
      promoEligible: vs.some((v) => eligible.has(v.id)),
      wishlisted: wish.has(r.id),
    };
  });
}

async function list(filters, locale, userId) {
  const vis = await visibility();
  const { total, rows } = await repo.listProducts(filters, locale, vis);
  return {
    items: await enrich(rows, locale, userId),
    page: filters.page, pageSize: filters.page_size, total,
    totalPages: Math.max(1, Math.ceil(total / filters.page_size)),
  };
}

async function detail(slug, locale, userId) {
  const vis = await visibility();
  const p = await repo.productBySlug(slug, locale, vis);
  if (!p) throw E.notFound('PRODUCT_NOT_FOUND');
  const [card] = await enrich([{ id: p.id, slug: p.slug, name: p.name, subtitle: p.subtitle, card_text: p.card_text, min_price: null, max_price: null, is_new: p.is_new, is_bestseller: p.is_bestseller, is_gift_suggestion: p.is_gift_suggestion, is_placeholder: p.is_placeholder }], locale, userId);
  const [notes, reviews] = await Promise.all([repo.notesFor(p.id, locale), repo.reviewsFor(p.id)]);
  const prices = card.variants.map((v) => v.price);
  return {
    ...card,
    priceFrom: prices.length ? Math.min(...prices) : null,
    priceTo: prices.length ? Math.max(...prices) : null,
    description: p.short_description, character: p.character_text, usageTips: p.usage_tips,
    gender: p.gender, concentration: p.concentration, intensity: p.intensity,
    family: p.family_key ? { key: p.family_key, name: p.family_name } : null,
    meters: { longevity: p.longevity_pct, intensity: p.intensity_pct },
    notes: { top: notes.filter((n) => n.tier === 'top'), heart: notes.filter((n) => n.tier === 'heart'), base: notes.filter((n) => n.tier === 'base') },
    reviews: {
      items: reviews,
      average: reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null,
      count: reviews.length,
    },
  };
}

async function similar(slug, locale, userId) {
  const vis = await visibility();
  const p = await repo.productBySlug(slug, locale, vis);
  if (!p) throw E.notFound('PRODUCT_NOT_FOUND');
  const ids = (await repo.similarIds(p.id, 4, vis)).map((r) => r.id);
  if (!ids.length) return { items: [] };
  const rows = await repo.cardRowsByIds(ids, locale);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { items: await enrich(ids.map((id) => byId.get(id)).filter(Boolean), locale, userId) };
}
const EMPTY_FILTERS = { collection: [], category: [], gender: [], family: [], intensity: [], notes: [], sort: 'newest', page: 1, page_size: 60 };

async function suggest(q, locale) {
  const vis = await visibility();
  const { rows } = await repo.listProducts({ ...EMPTY_FILTERS, q, page_size: 6 }, locale, vis);
  return { items: await enrich(rows, locale, null) };
}

module.exports = { presentCards: enrich, list, detail, similar, suggest, facets: async (locale) => repo.facets(locale, await visibility()) };
