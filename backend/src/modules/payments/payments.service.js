'use strict';
/**
 * Payment callbacks (T5) and hold expiry (T6) — Phase 2 §M.2, diagram Q.3.
 * Every path is idempotent and order-independent:
 *   - duplicate events are absorbed by UNIQUE(provider, provider_event_id)
 *   - payment / order transitions are conditional on their current status
 *   - a 'failed' arriving after 'paid' cannot downgrade anything
 */
const { withTransaction, one, many, q } = require('../../database/db');
const ordersRepo = require('../orders/orders.repository');
const inventory = require('../inventory/inventory.service');
const giftcards = require('../gift-cards/giftcards.service');
const promocodes = require('../promo-codes/promocodes.service');
const outbox = require('../../services/outbox');
const rules = require('../../services/businessRules');
const logger = require('../../config/logger');

async function storeEvent(c, ev, result) {
  return one(c, `INSERT INTO payment_events (provider, provider_event_id, payment_id, event_type, signature_valid, payload_redacted, payload_sha256, processing_result)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`,
  [ev.provider, ev.providerEventId, ev.paymentExists ? ev.paymentId : null, ev.outcome || ev.kind, ev.signatureValid, ev.payloadRedacted, ev.payloadSha256, result]);
}

async function adminAlert(c, type, payload) {
  await q(c, 'INSERT INTO admin_notifications (type, payload) VALUES ($1,$2)', [type, payload]);
}

/** Apply a verified "paid" to an order: commit stock, capture gift cards, use promo code, issue cards. */
async function applyPaid(c, order, source, from = 'pending_payment') {
  await inventory.commit(c, order.id);
  await giftcards.capture(c, order.id);
  await promocodes.markUsed(c, order.id);
  await giftcards.issueForOrder(c, order);
  await ordersRepo.history(c, order.id, from, 'received', source);
  await outbox.enqueue(c, { dedupeKey: `order_confirmation:${order.id}`, to: order.email, template: 'order_confirmation', locale: order.locale, payload: { orderNumber: order.order_number, total: order.total_amd } });
}

/**
 * @param ev normalised event from a provider adapter:
 *   { provider, kind: 'result', outcome: 'paid'|'failed'|'cancelled', paymentId, amount, currency,
 *     signatureValid, providerEventId, providerPaymentId, cardLast4?, payloadRedacted, payloadSha256 }
 * @returns { status: 'applied'|'duplicate'|'rejected'|'ignored', httpStatus }
 */
async function handleResult(ev) {
  return withTransaction(async (c) => {
    const payment = ev.paymentId ? await one(c, 'SELECT * FROM payments WHERE id = $1', [ev.paymentId]) : null;
    ev.paymentExists = Boolean(payment);
    ev.providerEventId = ev.providerEventId || `${ev.paymentId}:${ev.outcome}:${ev.payloadSha256.slice(0, 16)}`;

    if (!ev.signatureValid) {
      await storeEvent(c, ev, 'rejected');
      logger.warn({ provider: ev.provider, paymentId: ev.paymentId }, 'payment callback with invalid signature');
      return { status: 'rejected', httpStatus: 400 };
    }
    if (!payment || payment.provider !== ev.provider) {
      await storeEvent(c, ev, 'rejected');
      await adminAlert(c, 'payment_unknown', { provider: ev.provider, paymentId: ev.paymentId });
      return { status: 'rejected', httpStatus: 404 };
    }
    const inserted = await storeEvent(c, ev, 'received');
    if (!inserted) return { status: 'duplicate', httpStatus: 200 };

    const setResult = (r) => q(c, 'UPDATE payment_events SET processing_result = $2 WHERE id = $1', [inserted.id, r]);

    if (ev.amount !== payment.amount_amd || (ev.currency && ev.currency !== 'AMD')) {
      await setResult('rejected');
      await q(c, "UPDATE orders SET status = 'needs_attention' WHERE id = $1 AND status = 'pending_payment'", [payment.order_id]);
      await adminAlert(c, 'payment_amount_mismatch', { orderId: payment.order_id, expected: payment.amount_amd, got: ev.amount });
      return { status: 'rejected', httpStatus: 200 };
    }

    if (ev.outcome === 'paid') {
      const paid = await one(c, `UPDATE payments SET status = 'paid', paid_at = now(), provider_payment_id = COALESCE($2, provider_payment_id),
                                   card_last4 = $3 WHERE id = $1 AND status IN ('created','pending') RETURNING *`,
      [payment.id, ev.providerPaymentId || null, ev.cardLast4 && /^\d{4}$/.test(ev.cardLast4) ? ev.cardLast4 : null]);
      if (!paid) { await setResult('ignored_out_of_order'); return { status: 'ignored', httpStatus: 200 }; }

      const order = await ordersRepo.byId(c, payment.order_id, true);
      if (order.status === 'pending_payment') {
        const o = await ordersRepo.transition(c, order.id, ['pending_payment'], 'received', { paymentStatus: 'paid' });
        await applyPaid(c, o, 'payment_callback');
      } else if (order.status === 'cancelled') {
        // Late payment after the hold expired (Phase 2 §N, D35).
        // Gift-card balances and promo-code uses were already returned on expiry; reviving such an
        // order automatically could leave it paid but undebited, so those go to manual review.
        const usedCredits = order.gift_card_applied_amd > 0 || order.promo_code_id != null;
        await c.query('SAVEPOINT rehold');
        const ok = !usedCredits && await inventory.reHoldReleased(c, order.id);
        if (ok) {
          await c.query('RELEASE SAVEPOINT rehold');
          const o = await ordersRepo.transition(c, order.id, ['cancelled'], 'received', { paymentStatus: 'paid' });
          await applyPaid(c, o, 'payment_callback', 'cancelled');
        } else {
          await c.query('ROLLBACK TO SAVEPOINT rehold');
          await ordersRepo.transition(c, order.id, ['cancelled'], 'needs_attention', { paymentStatus: 'paid' });
          await ordersRepo.history(c, order.id, 'cancelled', 'needs_attention', 'payment_callback', null,
            usedCredits ? 'late payment, order used gift card / promo code' : 'late payment, stock unavailable');
          await adminAlert(c, 'late_payment_needs_review', { usedCredits, orderId: order.id, policy: await rules.get('payments.late_payment_policy', 'manual_review') });
        }
      } else {
        await q(c, "UPDATE orders SET payment_status = 'paid' WHERE id = $1", [order.id]);
      }
      await setResult('applied');
      return { status: 'applied', httpStatus: 200 };
    }

    if (ev.outcome === 'failed' || ev.outcome === 'cancelled') {
      const upd = await one(c, `UPDATE payments SET status = $2, failure_code = $3 WHERE id = $1 AND status IN ('created','pending') RETURNING id`,
        [payment.id, ev.outcome, ev.outcome]);
      if (!upd) { await setResult('ignored_out_of_order'); return { status: 'ignored', httpStatus: 200 }; }
      if (await rules.get('payments.release_hold_on_failure', false)) await expireOrder(c, payment.order_id, 'payment_failed'); // D31
      await setResult('applied');
      return { status: 'applied', httpStatus: 200 };
    }
    await setResult('ignored_out_of_order');
    return { status: 'ignored', httpStatus: 200 };
  });
}

/** Cancel a still-unpaid order and give back everything it holds. Conditional on pending_payment. */
async function expireOrder(c, orderId, reason) {
  const o = await ordersRepo.transition(c, orderId, ['pending_payment'], 'cancelled', { cancelReason: reason, paymentStatus: 'failed' });
  if (!o) return false; // a payment won the race
  await inventory.release(c, orderId);
  await giftcards.release(c, orderId);
  await promocodes.releaseFor(c, orderId);
  await q(c, "UPDATE payments SET status = 'cancelled' WHERE order_id = $1 AND status IN ('created','pending')", [orderId]);
  await ordersRepo.history(c, orderId, 'pending_payment', 'cancelled', 'job', null, reason);
  return true;
}

/** T6 — run by the worker every minute; safe with several workers (SKIP LOCKED, race test R9). */
async function expireHolds(batch = 100) {
  return withTransaction(async (c) => {
    const due = await many(c, `SELECT id FROM orders WHERE status = 'pending_payment' AND reservation_expires_at < now()
                                ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, [batch]);
    let n = 0;
    for (const o of due) if (await expireOrder(c, o.id, 'hold_expired')) n += 1;
    return n;
  });
}

/** Order status for 43/44 pages and mobile polling. Guests prove ownership with the order email. */
async function publicStatus(orderNumber, req, email) {
  const o = await ordersRepo.byNumber(null, orderNumber);
  const owner = o && ((req.user && o.user_id === req.user.id) || (!o.user_id && email && email.toLowerCase() === o.email.toLowerCase()));
  if (!owner) return null;
  const last = await one(null, 'SELECT status, failure_code FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1', [o.id]);
  return { number: o.order_number, status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method,
    total: o.total_amd, reservationExpiresAt: o.reservation_expires_at, lastPayment: last };
}

module.exports = { handleResult, expireHolds, expireOrder, publicStatus };
