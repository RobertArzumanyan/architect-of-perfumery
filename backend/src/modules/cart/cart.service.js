'use strict';
const { withTransaction, one } = require('../../database/db');
const repo = require('./cart.repository');
const identity = require('./cart.identity');
const pricing = require('../pricing/pricing.service');
const settingsRepo = require('../settings/settings.repository');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');
const { sha256, normalizeGiftCode } = require('../../utils/crypto');

async function inputFromCart(client, cart, req, extra = {}) {
  // Sequential on purpose: `client` may be a single transaction connection, which cannot run queries in
  // parallel (pg deprecates it and pg@9 will reject it).
  const items = await repo.items(client, cart.id);
  const gcItems = await repo.giftCardItems(client, cart.id);
  const giftCardIds = await repo.appliedGiftCardIds(client, cart.id);
  const settings = await settingsRepo.get(client);
  return {
    lines: items.map((i) => ({ itemId: i.id, variantId: i.variant_id, quantity: i.quantity, giftWrapOptionId: i.gift_wrap_option_id })),
    giftCardItems: gcItems.map((g) => ({ id: g.id, designId: g.design_id, amount: g.amount_amd, recipientName: g.recipient_name, recipientEmail: g.recipient_email, message: g.message, sendAt: g.send_at })),
    promoCodeId: cart.promo_code_id, giftCardIds,
    userId: req.user ? req.user.id : null, email: req.user ? req.user.email : extra.email || null,
    locale: req.locale, christmasMode: settings.christmas_mode,
    deliveryMethodId: extra.deliveryMethodId || null,
  };
}

/** Cart view = server-priced quote + cart line ids for editing. */
async function view(client, cart, req, extra) {
  if (!cart) return emptyView();
  const input = await inputFromCart(client, cart, req, extra);
  const quote = await pricing.computeCart(client, input);
  const idByVariantWrap = new Map(input.lines.map((l) => [`${l.variantId}:${l.giftWrapOptionId || ''}`, l.itemId]));
  quote.lines = quote.lines.map((l) => ({ itemId: idByVariantWrap.get(`${l.variantId}:${l.giftWrapOptionId || ''}`), ...l }));
  const count = quote.lines.reduce((s, l) => s + l.quantity, 0) + quote.gifts.length + quote.giftCardLines.length;
  return { cartId: cart.id, itemCount: count, ...quote };
}

function emptyView() {
  return {
    cartId: null, itemCount: 0, currency: 'AMD', lines: [], gifts: [], giftCardLines: [], appliedGiftCards: [],
    promoCode: null, promotion: null, delivery: null, needsDelivery: false,
    totals: { subtotal: 0, promoGiftDiscount: 0, promoCodeDiscount: 0, giftWrap: 0, delivery: 0, giftCardApplied: 0, total: 0 },
    issues: [], pricingHash: null,
  };
}

/** T1: every mutation locks the cart row so two tabs cannot interleave. */
async function mutate(req, res, fn) {
  const { newGuestToken, result } = await withTransaction(async (c) => {
    const { cart, newGuestToken: t } = await identity.resolve(c, req, { create: true, lock: true });
    const r = await fn(c, cart);
    await repo.touch(c, cart.id);
    return { newGuestToken: t, result: { cart, r } };
  });
  identity.exposeToken(req, res, newGuestToken);
  return result;
}

async function assertVariantSellable(c, variantId) {
  const v = await one(c, `SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
                          WHERE v.id = $1 AND v.is_active AND p.status = 'active'`, [variantId]);
  if (!v) throw E.notFound('PRODUCT_UNAVAILABLE');
}

async function assertMixAllowed(c, cartId, adding) {
  if (await rules.get('giftcards.allow_mixed_cart', true)) return; // D29
  const items = await repo.items(c, cartId); const gcs = await repo.giftCardItems(c, cartId);
  if ((adding === 'product' && gcs.length) || (adding === 'gift_card' && items.length)) throw E.conflict('MIXED_CART_NOT_ALLOWED');
}

async function assertGiftCardItem(c, item) {
  const s = await settingsRepo.get(c);
  const d = await one(c, 'SELECT id, theme, is_active FROM gift_card_designs WHERE id = $1', [item.designId]);
  if (!d || !d.is_active || (d.theme === 'christmas' && !s.christmas_mode)) throw E.badRequest('GIFT_CARD_DESIGN_UNAVAILABLE');
  const presets = await rules.get('giftcards.amount_presets', [10000, 25000, 50000, 100000]);
  const min = await rules.get('giftcards.custom_amount_min', Math.min(...presets));
  const max = await rules.get('giftcards.custom_amount_max', Math.max(...presets));
  if (!presets.includes(item.amount) && (item.amount < min || item.amount > max)) {
    throw E.validation([{ in: 'body', path: 'amount', code: 'out_of_range', message: `${min}–${max}` }]);
  }
  if (item.sendAt && item.sendAt < new Date().toISOString().slice(0, 10)) {
    throw E.validation([{ in: 'body', path: 'sendAt', code: 'in_past', message: 'sendAt must be today or later' }]);
  }
}

module.exports = {
  async get(req, res, extra) {
    const { cart } = await identity.resolve(null, req);
    res.set('Cache-Control', 'no-store');
    return view(null, cart, req, extra);
  },
  async addItem(req, res, body) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      await assertVariantSellable(c, body.variantId);
      await assertMixAllowed(c, cart.id, 'product');
      await repo.upsertItem(c, cart.id, body.variantId, body.quantity, body.giftWrapOptionId || null);
    });
    return view(null, cart, req);
  },
  async updateItem(req, res, itemId, body) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      const row = await repo.setItem(c, cart.id, itemId, body.quantity, body.giftWrapOptionId ?? null);
      if (!row) throw E.notFound('CART_ITEM_NOT_FOUND');
    });
    return view(null, cart, req);
  },
  async removeItem(req, res, itemId) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      if (!(await repo.deleteItem(c, cart.id, itemId))) throw E.notFound('CART_ITEM_NOT_FOUND');
    });
    return view(null, cart, req);
  },
  async addGiftCardItem(req, res, body) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      await assertGiftCardItem(c, body);
      await assertMixAllowed(c, cart.id, 'gift_card');
      await repo.addGiftCardItem(c, cart.id, body);
    });
    return view(null, cart, req);
  },
  async updateGiftCardItem(req, res, id, body) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      await assertGiftCardItem(c, body);
      if (!(await repo.updateGiftCardItem(c, cart.id, id, body))) throw E.notFound('CART_ITEM_NOT_FOUND');
    });
    return view(null, cart, req);
  },
  async removeGiftCardItem(req, res, id) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      if (!(await repo.deleteGiftCardItem(c, cart.id, id))) throw E.notFound('CART_ITEM_NOT_FOUND');
    });
    return view(null, cart, req);
  },
  async applyPromoCode(req, res, code) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      const pc = await one(c, 'SELECT id FROM promo_codes WHERE code = $1', [code]);
      if (!pc) throw E.badRequest('PROMO_CODE_INVALID');
      await repo.setPromoCode(c, cart.id, pc.id);
      const v = await view(c, { ...cart, promo_code_id: pc.id }, req);
      if (v.promoCode && !v.promoCode.valid) {
        const issue = v.issues.find((i) => i.code.startsWith('PROMO_CODE'));
        throw E.badRequest(issue ? issue.code : 'PROMO_CODE_INVALID'); // rolls back the assignment
      }
    });
    return view(null, cart, req);
  },
  async removePromoCode(req, res) {
    const { cart } = await mutate(req, res, async (c, cart) => repo.setPromoCode(c, cart.id, null));
    return view(null, cart, req);
  },
  async applyGiftCard(req, res, code) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      const gc = await one(c, 'SELECT id, status, balance_amd, expires_at FROM gift_cards WHERE code_hash = $1', [sha256(normalizeGiftCode(code))]);
      if (!gc) throw E.badRequest('GIFT_CARD_INVALID');
      if (gc.status !== 'active' || (gc.expires_at && new Date(gc.expires_at) <= new Date())) throw E.badRequest('GIFT_CARD_INACTIVE');
      if (gc.balance_amd <= 0) throw E.badRequest('GIFT_CARD_EMPTY');
      await repo.applyGiftCard(c, cart.id, gc.id);
    });
    return view(null, cart, req);
  },
  async removeGiftCard(req, res, giftCardId) {
    const { cart } = await mutate(req, res, async (c, cart) => {
      if (!(await repo.removeGiftCard(c, cart.id, giftCardId))) throw E.notFound('GIFT_CARD_NOT_APPLIED');
    });
    return view(null, cart, req);
  },
  /** T2: merge the guest cart into the user's cart after sign-in (both rows locked in id order). */
  async mergeGuestCart(userId, guestTokenValue) {
    if (!guestTokenValue) return;
    await withTransaction(async (c) => {
      const guest = await repo.byGuestHash(c, sha256(guestTokenValue));
      if (!guest) return;
      const userCart = (await repo.byUser(c, userId)) || (await repo.createForUser(c, userId));
      const [first, second] = [guest.id, userCart.id].sort((a, b) => a - b);
      await repo.byId(c, first, true); await repo.byId(c, second, true);
      for (const i of await repo.items(c, guest.id)) await repo.upsertItem(c, userCart.id, i.variant_id, i.quantity, i.gift_wrap_option_id);
      for (const g of await repo.giftCardItems(c, guest.id)) {
        await repo.addGiftCardItem(c, userCart.id, { designId: g.design_id, amount: g.amount_amd, recipientName: g.recipient_name, recipientEmail: g.recipient_email, message: g.message, sendAt: g.send_at });
      }
      for (const id of await repo.appliedGiftCardIds(c, guest.id)) await repo.applyGiftCard(c, userCart.id, id);
      if (guest.promo_code_id && !userCart.promo_code_id) await repo.setPromoCode(c, userCart.id, guest.promo_code_id);
      await repo.deleteCart(c, guest.id);
    });
  },
  view, inputFromCart, emptyView,
};
