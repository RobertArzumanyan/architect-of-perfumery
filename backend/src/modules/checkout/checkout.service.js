'use strict';
/**
 * Checkout (Figma 42) — quote and order creation. Order creation is transaction T3 of Phase 2 §M.2
 * (diagram Q.1). Lock order: cart → promo_codes → gift_cards → inventory (ascending variant_id).
 */
const { withTransaction, one, many } = require('../../database/db');
const lifecycle = require('../payments/lifecycle.service');
const cartIdentity = require('../cart/cart.identity');
const cartService = require('../cart/cart.service');
const cartRepo = require('../cart/cart.repository');
const pricing = require('../pricing/pricing.service');
const inventory = require('../inventory/inventory.service');
const giftcards = require('../gift-cards/giftcards.service');
const promocodes = require('../promo-codes/promocodes.service');
const ordersRepo = require('../orders/orders.repository');
const settingsRepo = require('../settings/settings.repository');
const providers = require('../../integrations/payments');
const outbox = require('../../services/outbox');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');
const legal = require('../legal/legal.service');

const BLOCKING = new Set(['PRICE_NOT_SET', 'PRODUCT_UNAVAILABLE', 'INSUFFICIENT_STOCK', 'GIFT_WRAP_UNAVAILABLE', 'DELIVERY_METHOD_UNAVAILABLE',
  'GIFT_CARD_INACTIVE', 'PROMO_CODE_INVALID', 'PROMO_CODE_NOT_STARTED', 'PROMO_CODE_EXPIRED', 'PROMO_CODE_EXHAUSTED',
  'PROMO_CODE_MIN_ORDER', 'PROMO_CODE_NOT_STACKABLE', 'PROMO_CODE_USER_LIMIT']);

async function quote(req, { deliveryMethodId, email }) {
  const { cart } = await cartIdentity.resolve(null, req);
  if (!cart) return cartService.emptyView();
  return cartService.view(null, cart, req, { deliveryMethodId, email });
}

function paymentMethodFor(requested, total) {
  if (total === 0) return 'gift_card_only';
  return requested;
}

/**
 * @param body { pricingHash, paymentMethod: 'cod'|'idram'|'card', deliveryMethodId?, address?, email, phone, notes? }
 */
async function createOrder(req, body, idempotencyKey) {
  const existing = await ordersRepo.byIdempotencyKey(null, idempotencyKey);
  if (existing) {
    // Repeated request (double click, network retry): same order, and for cards the SAME bank attempt —
    // never a second initialisation / charge.
    if (existing.payment_method === 'card') {
      const last = await one(null, "SELECT * FROM payments WHERE order_id = $1 AND provider = 'card_gateway' ORDER BY id DESC LIMIT 1", [existing.id]);
      return finishResponse(existing, existing.status === 'pending_payment' ? lifecycle.actionFor(last) : null);
    }
    return finishResponse(existing, null);
  }

  const result = await withTransaction(async (c) => {
    // Terms and Conditions (+ the linked policies) must be accepted at their current published versions (bank VPOS rules).
    const accepted = await legal.verifyAcceptance(c, 'order', body.legal);
    const { cart } = await cartIdentity.resolve(c, req, { lock: true });
    if (!cart) throw E.badRequest('CART_EMPTY');
    if (cart.promo_code_id) await one(c, 'SELECT id FROM promo_codes WHERE id = $1 FOR UPDATE', [cart.promo_code_id]);
    const input = await cartService.inputFromCart(c, cart, req, { deliveryMethodId: body.deliveryMethodId, email: body.email });
    await giftcards.lockCards(c, input.giftCardIds);
    if (!input.lines.length && !input.giftCardItems.length) throw E.badRequest('CART_EMPTY');

    // Re-price on LOCKED inventory rows and compare with what the customer saw (Phase 2 §G.8).
    const q = await pricing.computeCart(c, input, { lockInventory: true });
    const blocking = q.issues.filter((i) => BLOCKING.has(i.code));
    if (blocking.length) throw E.conflict(blocking[0].code === 'INSUFFICIENT_STOCK' ? 'OUT_OF_STOCK' : blocking[0].code, { issues: blocking, quote: q });
    if (q.pricingHash !== body.pricingHash) throw E.conflict('PRICING_CHANGED', { quote: q });
    if (q.needsDelivery) {
      if (!q.delivery) throw E.validation([{ in: 'body', path: 'deliveryMethodId', code: 'required', message: 'delivery method required' }]);
      if (q.delivery.requiresAddress && !body.address) throw E.validation([{ in: 'body', path: 'address', code: 'required', message: 'address required' }]);
    }

    const method = paymentMethodFor(body.paymentMethod, q.totals.total);
    if (method === 'gift_card_only' && q.giftCardLines.length && !(await rules.get('giftcards.purchasable_with_gift_card', false))) {
      throw E.conflict('GIFT_CARD_CANNOT_PAY_GIFT_CARD');
    }
    if (method === 'cod') {
      const max = await rules.get('cod.max_order_amd', null); // D25
      if (max != null && q.totals.total > max) throw E.conflict('COD_LIMIT_EXCEEDED', { max });
    }
    const provider = method === 'gift_card_only' ? null : providers.forMethod(method);
    if (provider && !(await providers.isAvailable(provider))) throw E.unavailable('PAYMENT_METHOD_NOT_CONFIGURED', { method });

    const settings = await settingsRepo.get(c);
    const online = method === 'idram' || method === 'card';
    const expiresAt = online ? new Date(Date.now() + settings.reservation_ttl_minutes * 60_000) : null;
    const immediate = method === 'gift_card_only';
    const status = online ? 'pending_payment' : 'received';

    const order = await ordersRepo.insertOrder(c, {
      idempotencyKey, userId: req.user ? req.user.id : null, email: body.email, phone: body.phone, locale: req.locale,
      status, paymentStatus: immediate ? 'paid' : (online ? 'pending' : 'unpaid'), paymentMethod: method,
      deliveryMethodId: q.needsDelivery ? q.delivery.methodId : null,
      deliveryAddress: q.needsDelivery && body.address ? body.address : null,
      t: q.totals, promoCodeId: q.promoCode ? cart.promo_code_id : null,
      promotionId: q.promotion && q.gifts.length ? q.promotion.id : null,
      promotionVersion: q.promotion && q.gifts.length ? q.promotion.version : null,
      snapshot: q, theme: settings.christmas_mode ? 'christmas' : 'regular',
      reservationExpiresAt: expiresAt, notes: body.notes,
    });

    if (q.promoCode) await promocodes.consume(c, cart.promo_code_id, order.id, order.user_id, order.email);
    await giftcards.hold(c, order.id, q.appliedGiftCards);
    await inventory.hold(c, order.id, [
      ...q.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, isPromoGift: false })),
      ...q.gifts.map((g) => ({ variantId: g.variantId, quantity: 1, isPromoGift: true })),
    ], expiresAt);

    for (const l of q.lines) {
      await ordersRepo.insertItem(c, { orderId: order.id, itemType: 'product', variantId: l.variantId, name: l.name, volumeMl: l.volumeMl,
        quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.unitPrice * l.quantity, giftWrapOptionId: l.giftWrapOptionId, giftWrapAmd: l.giftWrapAmd });
    }
    for (const g of q.gifts) {
      await ordersRepo.insertItem(c, { orderId: order.id, itemType: 'product', variantId: g.variantId, name: g.name, volumeMl: g.volumeMl,
        quantity: 1, unitPrice: g.unitPrice, discount: g.unitPrice, lineTotal: 0, isPromoGift: true, promotionId: q.promotion.id, groupIndex: g.groupIndex });
    }
    for (const gc of q.giftCardLines) {
      const item = await ordersRepo.insertItem(c, { orderId: order.id, itemType: 'gift_card', name: 'Gift card', quantity: 1, unitPrice: gc.amount, lineTotal: gc.amount });
      await ordersRepo.insertGiftCardLine(c, item.id, gc);
    }
    await ordersRepo.history(c, order.id, null, status, 'customer');
    await legal.recordAcceptance(c, 'order', order.id, accepted, req, body.email);

    let payment = null;
    if (provider || method === 'cod') {
      payment = await one(c, `INSERT INTO payments (order_id, provider, amount_amd, status) VALUES ($1,$2,$3,'created') RETURNING *`,
        [order.id, method === 'cod' ? 'cod' : provider.key, q.totals.total]);
    }
    if (immediate) {
      await inventory.commit(c, order.id);
      await giftcards.capture(c, order.id);
      await giftcards.issueForOrder(c, order);
      await promocodes.markUsed(c, order.id);
    }
    if (!online) {
      await outbox.enqueue(c, { dedupeKey: `order_confirmation:${order.id}`, to: order.email, template: 'order_confirmation', locale: order.locale, payload: { orderNumber: order.order_number, total: order.total_amd } });
    }
    await cartRepo.clear(c, cart.id);
    return { order, payment, provider };
  });

  // T4: talk to the provider OUTSIDE the DB transaction.
  let action = null;
  if (result.provider && result.payment && result.order.status === 'pending_payment') {
    action = await result.provider.createPayment({ order: result.order, payment: result.payment, locale: req.locale });
    // Card attempts manage their own status (lifecycle.service); Idram's hand-off is a plain form.
    if (result.provider.key !== 'card_gateway') await one(null, "UPDATE payments SET status = 'pending' WHERE id = $1 AND status = 'created' RETURNING id", [result.payment.id]);
  }
  return finishResponse(result.order, action);
}

function finishResponse(order, action) {
  return {
    order: { id: order.id, number: order.order_number, status: order.status, paymentStatus: order.payment_status,
      paymentMethod: order.payment_method, total: order.total_amd, reservationExpiresAt: order.reservation_expires_at },
    paymentAction: action, // { type: 'redirect', url } | { type: 'form_post', url, fields } | { type: 'pending' } | { type: 'failed', code } | { type: 'none' } | null
  };
}

/**
 * 44 Payment failed: "Try again" (same method) or "Choose another method" (another ONLINE method) — a new
 * attempt on the same order while its stock hold is valid. Switching to cash on delivery is not offered here
 * because a COD order follows a different stock/confirmation flow (open question D37).
 */
async function retryPayment(req, orderNumber, newMethod) {
  let order = await ordersRepo.byNumber(null, orderNumber);
  if (!order || (order.user_id && (!req.user || req.user.id !== order.user_id))) throw E.notFound('ORDER_NOT_FOUND');
  if (order.status !== 'pending_payment' || !order.reservation_expires_at || new Date(order.reservation_expires_at) <= new Date()) {
    throw E.conflict('ORDER_NOT_PAYABLE');
  }
  if (newMethod && newMethod !== order.payment_method) {
    // Switching away from a card attempt that the customer may still complete at the bank would risk a double charge.
    const openCard = await many(null, "SELECT id FROM payments WHERE order_id = $1 AND provider = 'card_gateway' AND status IN ('created','pending','processing')", [order.id]);
    for (const p of openCard) await lifecycle.verifyPayment(p.id).catch(() => null);
    if (openCard.length && await one(null, "SELECT 1 FROM payments WHERE order_id = $1 AND provider = 'card_gateway' AND status IN ('created','processing','paid') LIMIT 1", [order.id])) {
      throw E.conflict('PAYMENT_IN_PROGRESS');
    }
    await one(null, "UPDATE payments SET status = 'cancelled', failure_code = 'method_switched' WHERE order_id = $1 AND provider = 'card_gateway' AND status = 'pending' RETURNING id", [order.id]);
    const switched = await one(null, `UPDATE orders SET payment_method = $2, updated_at = now()
       WHERE id = $1 AND status = 'pending_payment' AND payment_method IN ('idram', 'card') RETURNING *`, [order.id, newMethod]);
    if (!switched) throw E.conflict('ORDER_NOT_PAYABLE');
    order = switched;
  }
  const provider = providers.forMethod(order.payment_method);
  if (!provider || !(await providers.isAvailable(provider))) throw E.unavailable('PAYMENT_METHOD_NOT_CONFIGURED');

  if (provider.key === 'card_gateway') {
    // Never start a second bank attempt while an earlier one could still be paid: verify open attempts first.
    const open = await many(null, "SELECT * FROM payments WHERE order_id = $1 AND provider = 'card_gateway' AND status IN ('created','pending','processing') ORDER BY id", [order.id]);
    for (const p of open) await lifecycle.verifyPayment(p.id, { via: 'verification' }).catch(() => null);
    const still = await many(null, "SELECT * FROM payments WHERE order_id = $1 AND provider = 'card_gateway' AND status IN ('created','pending','processing','paid') ORDER BY id DESC", [order.id]);
    if (still.some((p) => p.status === 'paid')) throw E.conflict('ORDER_ALREADY_PAID');
    if (still.some((p) => p.status === 'processing' || p.status === 'created')) throw E.conflict('PAYMENT_IN_PROGRESS');
    const reusable = still.find((p) => p.status === 'pending' && p.redirect_url && p.expires_at && new Date(p.expires_at) > new Date());
    if (reusable) return finishResponse(order, { type: 'redirect', url: reusable.redirect_url });
    // A single new attempt per order at a time: the order row lock serialises concurrent "Try again" clicks.
    const payment = await withTransaction(async (c) => {
      const o = await one(c, "SELECT id FROM orders WHERE id = $1 AND status = 'pending_payment' FOR UPDATE", [order.id]);
      if (!o) throw E.conflict('ORDER_NOT_PAYABLE');
      const busy = await one(c, "SELECT id FROM payments WHERE order_id = $1 AND provider = 'card_gateway' AND status IN ('created','pending','processing')", [order.id]);
      if (busy) throw E.conflict('PAYMENT_IN_PROGRESS');
      await one(c, "UPDATE orders SET payment_status = 'pending' WHERE id = $1 RETURNING id", [order.id]);
      return one(c, `INSERT INTO payments (order_id, provider, amount_amd, status) VALUES ($1,'card_gateway',$2,'created') RETURNING *`, [order.id, order.total_amd]);
    });
    return finishResponse(order, await provider.createPayment({ order, payment, locale: req.locale }));
  }

  const payment = await one(null, `INSERT INTO payments (order_id, provider, amount_amd, status) VALUES ($1,$2,$3,'pending') RETURNING *`,
    [order.id, provider.key, order.total_amd]);
  return finishResponse(order, await provider.createPayment({ order, payment, locale: req.locale }));
}

module.exports = { quote, createOrder, retryPayment };
