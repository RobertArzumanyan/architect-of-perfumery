'use strict';
/**
 * Card payment lifecycle (hosted bank page), gateway-agnostic:
 *
 *   checkout → startCardPayment ─ initPayment ─▶ bank page ─▶ customer pays / declines / cancels
 *                                                   │                 │
 *                       signed notification ◀───────┘   browser return (no trust)
 *                                   │                                │
 *                                   └──────▶ verifyPayment ◀─────────┘ ◀── reconciliation job / admin "verify"
 *                                              getStatus (server-to-server)
 *                                              strict amount + currency check
 *                                              applyOutcome (conditional, idempotent)
 *
 * Rules: the order becomes paid ONLY from a server-side status verification; browser redirects and notifications
 * merely trigger it. Timeouts are "uncertain" (status processing) — never success, never failure.
 */
const env = require('../../config/env');
const { one, many, q, withTransaction } = require('../../database/db');
const cfg = require('./gatewayConfig.service');
const payments = require('./payments.service');
const gateways = require('../../integrations/payments/gateways');
const { redact, sha256, maskCardNumbers } = require('../../integrations/payments/redact');
const audit = require('../../services/audit');
const logger = require('../../config/logger');
const { E } = require('../../utils/errors');

const CALL_MS = () => env.PAYMENT_HTTP_TIMEOUT_MS + 2000;
const NOT_CREATED_GRACE_MS = 5 * 60_000;     // an uncertain init with nothing at the bank after this → failed
const EXPIRED_VERIFY_WINDOW_H = 24;          // keep checking expired attempts for late bank confirmations
const CALLBACK_MAX_AGE_S = 15 * 60;          // replay window for signed notifications

const source = (c, s, note = '') => q(c, "SELECT set_config('aop.payment_source', $1, true), set_config('aop.payment_note', $2, true)", [s, String(note).slice(0, 200)]);
const safeMsg = (e) => maskCardNumbers(String((e && e.message) || e || 'error')).slice(0, 300);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function event(c, payment, type, payload, result = 'applied', { eventId, signatureValid = true } = {}) {
  const red = JSON.parse(maskCardNumbers(JSON.stringify(payload || {})));
  return one(c, `INSERT INTO payment_events (provider, provider_event_id, payment_id, event_type, signature_valid, payload_redacted, payload_sha256, processing_result)
                 VALUES ('card_gateway', $1, $2, $3, $4, $5, $6, $7) ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`,
  [eventId || `${type}:${payment ? payment.payment_ref : 'none'}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, payment ? payment.id : null,
    type.slice(0, 40), signatureValid, red, sha256(payload || {}), result]);
}

function returnUrl(payment) { return `${env.PUBLIC_API_URL}/api/v1/payments/return/${payment.payment_ref}`; }
function callbackUrl(gateway) { return `${env.PUBLIC_API_URL}/api/v1/payments/card/callback/${gateway}`; }
function resultPageUrl(order, page) {
  const n = encodeURIComponent(String(order.order_number).replace('#', ''));
  return `${env.PUBLIC_WEB_URL}${['hy', 'ru'].includes(order.locale) ? `/${order.locale}` : ''}/checkout/${page}/${n}`;
}

/* ------------------------------------------------------------------ 1. initialisation */

/**
 * Called after the order transaction committed (never inside it: no network calls while holding locks).
 * @returns paymentAction for the storefront: { type: 'redirect', url } | { type: 'pending' } | { type: 'failed', code }
 */
async function startCardPayment({ order, payment }) {
  const active = await cfg.activeContext().catch((e) => { logger.error({ err: safeMsg(e) }, 'payment gateway config unreadable'); return null; });
  if (!active || !active.row || !active.adapter.implemented) {
    await withTransaction(async (c) => { await source(c, 'checkout', 'no active gateway'); await q(c, "UPDATE payments SET status = 'failed', failure_code = 'gateway_unavailable' WHERE id = $1 AND status = 'created'", [payment.id]); });
    return { type: 'failed', code: 'PAYMENT_METHOD_NOT_CONFIGURED' };
  }
  const { adapter, row, ctx } = active;
  const ttlMs = order.reservation_expires_at ? Math.max(60_000, new Date(order.reservation_expires_at) - Date.now()) : 30 * 60_000;
  const p = await withTransaction(async (c) => {
    await source(c, 'checkout');
    return one(c, `UPDATE payments SET gateway = $2, gateway_mode = $3, expires_at = now() + ($4::text || ' milliseconds')::interval
                   WHERE id = $1 AND status = 'created' RETURNING *`, [payment.id, row.gateway, row.mode, String(ttlMs)]);
  });
  if (!p) return actionFor(await one(null, 'SELECT * FROM payments WHERE id = $1', [payment.id])); // already started (replay)

  try {
    const r = await cfg.withTimeout(adapter.initPayment(ctx, {
      payment: p, order, locale: order.locale, description: `Architect of Perfumery ${order.order_number}`,
      returnUrl: returnUrl(p), callbackUrl: callbackUrl(row.gateway),
    }), CALL_MS(), 'initPayment');
    if (!r || !r.redirectUrl || !/^https?:\/\//.test(r.redirectUrl)) throw Object.assign(new Error('gateway returned no payment page'), { kind: 'invalid_response', uncertain: true });
    if (row.mode === 'production' && !/^https:/.test(r.redirectUrl)) throw Object.assign(new Error('gateway payment page is not HTTPS'), { kind: 'config', uncertain: false });
    await withTransaction(async (c) => {
      await source(c, 'checkout', 'redirected to bank');
      await q(c, `UPDATE payments SET status = 'pending', provider_payment_id = $2, redirect_url = $3 WHERE id = $1 AND status = 'created'`, [p.id, r.providerPaymentId || null, r.redirectUrl]);
      await event(c, p, 'init', { gateway: row.gateway, mode: row.mode, ...(r.raw || {}) }, 'applied', { eventId: `init:${p.payment_ref}` });
    });
    return { type: 'redirect', url: r.redirectUrl };
  } catch (e) {
    const uncertain = !!e.uncertain;
    await withTransaction(async (c) => {
      await source(c, 'checkout', uncertain ? 'initialisation outcome unknown' : 'initialisation refused');
      await q(c, `UPDATE payments SET status = $2, failure_code = $3, failure_message = $4, last_verify_error = $4 WHERE id = $1 AND status = 'created'`,
        [p.id, uncertain ? 'processing' : 'failed', uncertain ? null : (e.providerCode || e.kind || 'init_failed'), safeMsg(e)]);
      await event(c, p, uncertain ? 'init_uncertain' : 'init_failed', { gateway: row.gateway, kind: e.kind || 'error', message: safeMsg(e) }, uncertain ? 'received' : 'rejected', { eventId: `init:${p.payment_ref}` });
      if (!uncertain) {
        const open = await one(c, "SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('created','pending','processing') LIMIT 1", [p.order_id]);
        if (!open) await q(c, "UPDATE orders SET payment_status = 'failed' WHERE id = $1 AND status = 'pending_payment'", [p.order_id]);
      }
    });
    logger.warn({ paymentId: p.id, gateway: row.gateway, kind: e.kind, uncertain }, 'card payment initialisation did not complete');
    return uncertain ? { type: 'pending' } : { type: 'failed', code: 'PAYMENT_INIT_FAILED' };
  }
}

/** The storefront action for an existing attempt (idempotent replays of checkout / retry). */
function actionFor(payment) {
  if (!payment) return null;
  if (payment.status === 'pending' && payment.redirect_url && (!payment.expires_at || new Date(payment.expires_at) > new Date())) return { type: 'redirect', url: payment.redirect_url };
  if (payment.status === 'processing' || payment.status === 'pending' || payment.status === 'created') return { type: 'pending' };
  if (payment.status === 'paid') return { type: 'none' };
  return { type: 'failed', code: 'PAYMENT_NOT_COMPLETED' };
}

/* ------------------------------------------------------------------ 2. verification */

/**
 * Ask the bank for the real status of an attempt and apply it. Safe to call any number of times, concurrently.
 * @returns { status, changed, uncertain?, mismatch? }
 */
async function verifyPayment(paymentId, { via = 'verification', force = false } = {}) {
  const payment = await one(null, 'SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!payment || payment.provider !== 'card_gateway') throw E.notFound('PAYMENT_NOT_FOUND');
  const terminal = ['paid', 'failed', 'cancelled', 'refunded'].includes(payment.status);
  if (terminal && !force) return { status: payment.status, changed: false };
  if (!payment.gateway) return { status: payment.status, changed: false };

  let found;
  try { found = await cfg.contextFor(payment.gateway); } catch (e) { found = null; }
  if (!found || !found.ctx) {
    await q(null, 'UPDATE payments SET verify_attempts = verify_attempts + 1, last_verify_error = $2 WHERE id = $1', [payment.id, 'gateway configuration unavailable']);
    return { status: payment.status, changed: false, uncertain: true, error: 'GATEWAY_CONFIG_UNAVAILABLE' };
  }
  let res;
  try {
    res = await cfg.withTimeout(found.adapter.getStatus(found.ctx, { payment }), CALL_MS(), 'getStatus');
  } catch (e) {
    await withTransaction(async (c) => {
      await q(c, 'UPDATE payments SET verify_attempts = verify_attempts + 1, last_verify_error = $2 WHERE id = $1', [payment.id, safeMsg(e)]);
      await event(c, payment, 'verify_error', { via, kind: e.kind || 'error', message: safeMsg(e) }, 'received');
    });
    return { status: payment.status, changed: false, uncertain: true, error: e.kind || 'error' };
  }

  return withTransaction(async (c) => {
    const p = await one(c, 'SELECT * FROM payments WHERE id = $1 FOR UPDATE', [payment.id]);
    const raw = res.raw || {};
    const meta = { verified_at: true, verified_status: res.status, provider_response: JSON.parse(maskCardNumbers(JSON.stringify(raw))) };
    const touch = (err = null) => q(c, `UPDATE payments SET verified_at = now(), verified_status = $2, provider_response = $3, verify_attempts = verify_attempts + 1,
                                         last_verify_error = $4, provider_payment_id = COALESCE(provider_payment_id, $5) WHERE id = $1`,
    [p.id, meta.verified_status, meta.provider_response, err, res.providerPaymentId || null]);
    const eventId = `verify:${p.payment_ref}:${res.status}:${res.refundedAmount || 0}`;
    await source(c, via === 'admin' ? 'admin' : via, `bank status: ${res.status}`);

    // Strict amount / currency check for anything that moved money.
    if (['paid', 'refunded', 'partially_refunded'].includes(res.status) && (Number(res.amount) !== p.amount_amd || (res.currency || 'AMD') !== p.currency)) {
      await touch(`AMOUNT_MISMATCH: expected ${p.amount_amd} ${p.currency}, bank reported ${res.amount} ${res.currency}`);
      const ins = await event(c, p, 'verify_mismatch', { via, ...raw }, 'rejected', { eventId });
      if (ins) await payments.amountMismatch(c, p, Number(res.amount));
      return { status: p.status, changed: false, mismatch: true };
    }
    await touch();
    let outcome = null;
    if (res.status === 'paid') outcome = 'paid';
    else if (res.status === 'failed' || res.status === 'cancelled') outcome = res.status;

    let applied = 'ignored';
    if (outcome) {
      applied = await payments.applyOutcome(c, p, outcome, { providerPaymentId: res.providerPaymentId, cardLast4: res.cardLast4, source: 'payment_verification' });
    } else if (res.status === 'refunded' || res.status === 'partially_refunded') {
      const u = await one(c, `UPDATE payments SET status = $2, refunded_amd = $3 WHERE id = $1 AND status IN ('paid','partially_refunded') AND (status <> $2 OR refunded_amd <> $3) RETURNING id`,
        [p.id, res.status, Math.min(p.amount_amd, Number(res.refundedAmount) || 0)]);
      if (u) {
        applied = 'applied';
        await q(c, 'UPDATE orders SET payment_status = $2 WHERE id = $1', [p.order_id, res.status]);
        await q(c, "UPDATE payment_refunds SET status = 'succeeded', confirmed_at = now() WHERE payment_id = $1 AND status IN ('requested','uncertain')", [p.id]);
      }
    } else if (res.status === 'pending') {
      // The bank knows the attempt and is waiting for the customer.
      if (p.status === 'processing' || p.status === 'created') { await q(c, "UPDATE payments SET status = 'pending' WHERE id = $1", [p.id]); applied = 'applied'; }
      if (p.expires_at && new Date(p.expires_at) < new Date() && ['pending', 'processing', 'created'].includes(p.status)) {
        await source(c, 'job', 'attempt expired before the customer paid');
        await q(c, "UPDATE payments SET status = 'expired', failure_code = 'expired' WHERE id = $1 AND status IN ('created','pending','processing')", [p.id]);
        const open = await one(c, "SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('created','pending','processing') LIMIT 1", [p.order_id]);
        if (!open) await q(c, "UPDATE orders SET payment_status = 'failed' WHERE id = $1 AND status = 'pending_payment' AND payment_status = 'pending'", [p.order_id]);
        applied = 'applied';
      }
    } else if (res.status === 'not_found') {
      // Nothing at the bank. Only an uncertain initialisation can legitimately end here.
      if ((p.status === 'processing' || p.status === 'created') && Date.now() - new Date(p.created_at) > NOT_CREATED_GRACE_MS) {
        await q(c, "UPDATE payments SET status = 'failed', failure_code = 'not_created_at_bank' WHERE id = $1 AND status IN ('created','processing')", [p.id]);
        applied = 'applied';
      } else if (p.status === 'pending') {
        await q(c, 'UPDATE payments SET last_verify_error = $2 WHERE id = $1', [p.id, 'bank does not know this transaction']);
      }
    }
    // one event per distinct bank answer (repeated identical answers are not stored again)
    await event(c, p, 'verify', { via, ...raw }, applied === 'applied' ? 'applied' : 'duplicate', { eventId });
    const now = await one(c, 'SELECT status FROM payments WHERE id = $1', [p.id]);
    return { status: now.status, changed: now.status !== p.status, bankStatus: res.status };
  });
}

/* ------------------------------------------------------------------ 3. bank notifications and browser return */

async function handleCallback(gatewayKey, body) {
  const adapter = gateways.get(gatewayKey);
  if (!adapter || !adapter.parseCallback) return { httpStatus: 404, result: 'unknown_gateway' };
  let found;
  try { found = await cfg.contextFor(gatewayKey); } catch { found = null; }
  if (!found || !found.ctx) return { httpStatus: 503, result: 'not_configured' };
  const ev = adapter.parseCallback(body, found.ctx);
  const payment = UUID.test(ev.paymentRef) ? await one(null, 'SELECT * FROM payments WHERE payment_ref = $1', [ev.paymentRef]) : null;
  const payload = redact(body || {}, ev.allow || []);
  const stale = ev.timestamp && Math.abs(Date.now() / 1000 - ev.timestamp) > CALLBACK_MAX_AGE_S;
  const valid = ev.signatureValid && !stale;
  const stored = await event(null, payment, `callback:${ev.eventType || 'notification'}`, payload, valid && payment ? 'received' : 'rejected',
    { eventId: valid ? ev.providerEventId : `rejected:${sha256(body || {}).slice(0, 24)}:${Date.now()}`, signatureValid: !!ev.signatureValid });
  if (!ev.signatureValid) { logger.warn({ gateway: gatewayKey }, 'payment notification with invalid signature rejected'); return { httpStatus: 400, result: 'invalid_signature' }; }
  if (stale) return { httpStatus: 400, result: 'stale' };
  if (!payment || payment.gateway !== gatewayKey) return { httpStatus: 404, result: 'unknown_payment' };
  if (!stored) return { httpStatus: 200, result: 'duplicate' }; // replayed notification: already processed
  const v = await verifyPayment(payment.id, { via: 'callback' });
  return { httpStatus: 200, result: v.uncertain ? 'accepted_unverified' : 'verified', status: v.status };
}

/** Browser comes back from the bank: verify (never trust the URL), then show the matching storefront page. */
async function handleReturn(paymentRef) {
  if (!UUID.test(String(paymentRef))) return null;
  const payment = await one(null, 'SELECT * FROM payments WHERE payment_ref = $1', [paymentRef]);
  if (!payment) return null;
  const order = await one(null, 'SELECT order_number, locale FROM orders WHERE id = $1', [payment.order_id]);
  let status = payment.status;
  if (!['paid', 'failed', 'cancelled', 'refunded'].includes(status)) {
    const v = await verifyPayment(payment.id, { via: 'return' }).catch(() => ({ status }));
    status = v.status;
  }
  const page = status === 'paid' || status === 'refunded' || status === 'partially_refunded' ? 'success'
    : status === 'cancelled' ? 'cancelled' : (status === 'failed' || status === 'expired') ? 'failed' : 'pending';
  return resultPageUrl(order, page);
}

/* ------------------------------------------------------------------ 4. reconciliation job */

async function reconcile(batch = 25) {
  const due = await withTransaction(async (c) => {
    const rows = await many(c, `SELECT id, status, verify_attempts FROM payments
       WHERE provider = 'card_gateway' AND gateway IS NOT NULL
         AND COALESCE(next_verify_at, created_at + interval '60 seconds') <= now()
         AND (status IN ('pending','processing') OR (status = 'expired' AND created_at > now() - make_interval(hours => $2)))
       ORDER BY COALESCE(next_verify_at, created_at) LIMIT $1 FOR UPDATE SKIP LOCKED`, [batch, EXPIRED_VERIFY_WINDOW_H]);
    // claim + back-off: 1, 2, 4 … 15 min (expired attempts every 10 min) — several workers never verify the same row together
    for (const r of rows) {
      const mins = r.status === 'expired' ? 10 : Math.min(15, 2 ** Math.min(r.verify_attempts, 4));
      await q(c, "UPDATE payments SET next_verify_at = now() + make_interval(mins => $2) WHERE id = $1", [r.id, mins]);
    }
    return rows;
  });
  // stuck before initialisation (process died between order commit and the bank call)
  await withTransaction(async (c) => {
    await source(c, 'job', 'initialisation never started');
    await q(c, `UPDATE payments SET status = 'failed', failure_code = 'init_not_started'
                WHERE provider = 'card_gateway' AND status = 'created' AND created_at < now() - interval '10 minutes'`);
  });
  let n = 0;
  for (const r of due) {
    try {
      await verifyPayment(r.id, { via: 'job' });
      n += 1;
    } catch (e) { logger.error({ paymentId: r.id, err: safeMsg(e) }, 'payment reconciliation failed'); }
  }
  return n;
}

/* ------------------------------------------------------------------ 5. refunds (confirmed by the bank only) */

async function refund(paymentId, { amount, reason }, actor, ip) {
  const p = await one(null, 'SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!p || p.provider !== 'card_gateway') throw E.notFound('PAYMENT_NOT_FOUND');
  if (!['paid', 'partially_refunded'].includes(p.status)) throw E.conflict('PAYMENT_NOT_REFUNDABLE');
  const left = p.amount_amd - p.refunded_amd;
  const amt = Number.isInteger(amount) ? amount : left;
  if (amt <= 0 || amt > left) throw E.badRequest('REFUND_AMOUNT_INVALID', { max: left });
  const found = await cfg.contextFor(p.gateway);
  if (!found || !found.ctx) throw E.unavailable('GATEWAY_CONFIG_UNAVAILABLE');
  if (!found.adapter.supportsRefund) throw E.conflict('REFUND_NOT_SUPPORTED');
  let rf;
  try {
    rf = await one(null, `INSERT INTO payment_refunds (payment_id, amount_amd, reason, requested_by) VALUES ($1,$2,$3,$4) RETURNING *`, [p.id, amt, reason || null, actor]);
  } catch (e) {
    if (e.code === '23505') throw E.conflict('REFUND_IN_PROGRESS');
    throw e;
  }
  await audit.log(null, { actorId: actor, action: 'payments.refund.request', entity: 'payments', entityId: String(p.id), ip, diff: { amount: amt, reason: reason || null } });
  try {
    const r = await cfg.withTimeout(found.adapter.refund(found.ctx, { payment: p, amount: amt }), CALL_MS(), 'refund');
    await q(null, 'UPDATE payment_refunds SET provider_refund_id = $2 WHERE id = $1', [rf.id, r.providerRefundId || null]);
    await event(null, p, 'refund', { refund_id: rf.id, amount: amt, ...(r.raw || {}) }, 'received');
  } catch (e) {
    await q(null, 'UPDATE payment_refunds SET status = $2, failure_message = $3 WHERE id = $1', [rf.id, e.uncertain ? 'uncertain' : 'failed', safeMsg(e)]);
    await event(null, p, 'refund_error', { refund_id: rf.id, kind: e.kind, message: safeMsg(e) }, e.uncertain ? 'received' : 'rejected');
    if (!e.uncertain) throw E.conflict('REFUND_REJECTED', { message: safeMsg(e) });
  }
  // The refund counts only once the bank's status says so.
  const v = await verifyPayment(p.id, { via: 'admin', force: true });
  const after = await one(null, 'SELECT * FROM payment_refunds WHERE id = $1', [rf.id]);
  return { refund: after, payment: v };
}

module.exports = { startCardPayment, actionFor, verifyPayment, handleCallback, handleReturn, reconcile, refund, resultPageUrl };
