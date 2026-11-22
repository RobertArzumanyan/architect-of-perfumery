'use strict';
/**
 * MOCK card gateway — a complete simulated bank for development and automated tests (never in production).
 *
 * It behaves like a hosted-payment-page acquirer so the whole lifecycle can be exercised for real:
 *   initPayment   → creates the transaction "at the bank" (idempotent by our payment_ref) and returns the hosted page URL
 *   hosted page   → GET /api/v1/payments/mock-bank/:bankPaymentId (Pay / Decline / Cancel / close the tab)
 *   notification  → signed server-to-server callback (HMAC-SHA256 with the merchant's webhook secret)
 *   getStatus     → the bank's status API, used by the server to VERIFY every outcome
 *   refund        → partial / full refunds, confirmed by the bank
 *   testConnection→ credential check
 * The "bank side" lives in its own table (payment_mock_gateway_transactions), separate from our payments.
 * Test credentials of the mock bank: merchant MOCK-MERCHANT-001 · API key mock_sk_test_7f3a9c21 · webhook secret mock_whsec_test_51d0e8.
 */
const crypto = require('crypto');
const env = require('../../../config/env');
const { one, q } = require('../../../database/db');
const { ProviderError, timeout } = require('./errors');

const BANK_ACCOUNTS = { 'MOCK-MERCHANT-001': { apiKey: 'mock_sk_test_7f3a9c21', webhookSecret: 'mock_whsec_test_51d0e8' } };
const STATUS = { created: 'pending', paid: 'paid', declined: 'failed', cancelled: 'cancelled', refunded: 'refunded', partially_refunded: 'partially_refunded' };

/** Test-only behaviour switches (ignored outside NODE_ENV=test). */
const testHooks = { initTimeout: false, initReject: false, statusTimeout: false, delayMs: 0 };
const hook = (k) => env.isTest && testHooks[k];
const enabled = () => env.PAYMENT_SANDBOX_ENABLED && !env.isProd;

function authenticate({ config, secrets }) {
  if (!enabled()) throw new ProviderError('config', 'mock gateway is disabled on this server');
  const acct = BANK_ACCOUNTS[config.merchantId];
  const ok = acct && secrets.apiKey && secrets.apiKey.length === acct.apiKey.length
    && crypto.timingSafeEqual(Buffer.from(secrets.apiKey), Buffer.from(acct.apiKey));
  if (!ok) throw new ProviderError('auth', 'mock bank: merchant id or API key not accepted');
  return acct;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const signNotification = (secret, b) => crypto.createHmac('sha256', secret).update(`${b.bank_payment_id}|${b.merchant_order_id}|${b.event}|${b.ts}|${b.nonce}`).digest('hex');

function toResult(t) {
  if (!t) return { status: 'not_found', raw: { found: false } };
  const amount = t.simulate === 'amount_mismatch' ? t.amount_amd + 100 : t.amount_amd;
  return {
    status: STATUS[t.status], amount, currency: t.currency, providerPaymentId: t.bank_payment_id,
    cardLast4: t.status === 'paid' || t.status.endsWith('refunded') ? '4242' : null, refundedAmount: t.refunded_amd,
    raw: { bank_payment_id: t.bank_payment_id, merchant_order_id: t.merchant_order_id, bank_status: t.status, amount, currency: t.currency, refunded: t.refunded_amd, updated_at: t.updated_at },
  };
}

module.exports = {
  key: 'mock',
  label: 'Mock gateway (test)',
  description: 'Simulated bank for development and automated tests. Never charges real cards; unavailable in production.',
  implemented: true,
  modes: ['test'],
  supportsRefund: true,
  supportsConnectivityTest: true,
  available: enabled,
  fields: [
    { name: 'merchantId', label: 'Merchant ID', secret: false, required: true, help: 'Test merchant of the mock bank (see docs/payments/PAYMENTS.md).' },
    { name: 'apiKey', label: 'API key', secret: true, required: true, help: 'Test API key of the mock bank.' },
    { name: 'webhookSecret', label: 'Notification signing secret', secret: true, required: true, help: 'Test notification secret of the mock bank.' },
  ],
  testHooks,
  BANK_ACCOUNTS,
  signNotification,

  async testConnection(ctx) {
    authenticate(ctx);
    return { ok: true, message: 'Mock bank reachable; credentials accepted.' };
  },

  async initPayment(ctx, { payment, description, returnUrl, callbackUrl }) {
    authenticate(ctx);
    if (hook('delayMs')) await sleep(testHooks.delayMs);
    if (hook('initReject')) throw new ProviderError('rejected', 'mock bank declined to create the transaction', { code: 'MERCHANT_BLOCKED' });
    const bankId = `MOCK-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    // Idempotent at the bank: the same merchant order id never creates a second transaction.
    await q(null, `INSERT INTO payment_mock_gateway_transactions (bank_payment_id, merchant_id, merchant_order_id, amount_amd, currency, description, return_url, callback_url)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (merchant_order_id) DO NOTHING`,
    [bankId, ctx.config.merchantId, payment.payment_ref, payment.amount_amd, payment.currency || 'AMD', description, returnUrl, callbackUrl]);
    const t = await one(null, 'SELECT * FROM payment_mock_gateway_transactions WHERE merchant_order_id = $1', [payment.payment_ref]);
    if (hook('initTimeout')) throw timeout('initPayment'); // the bank created it, but our side never got the answer
    return { providerPaymentId: t.bank_payment_id, redirectUrl: `${env.PUBLIC_API_URL}/api/v1/payments/mock-bank/${t.bank_payment_id}`, raw: { bank_payment_id: t.bank_payment_id, status: t.status } };
  },

  async getStatus(ctx, { payment }) {
    authenticate(ctx);
    if (hook('statusTimeout')) throw timeout('getStatus');
    const t = payment.provider_payment_id
      ? await one(null, 'SELECT * FROM payment_mock_gateway_transactions WHERE bank_payment_id = $1', [payment.provider_payment_id])
      : await one(null, 'SELECT * FROM payment_mock_gateway_transactions WHERE merchant_order_id = $1', [payment.payment_ref]);
    if (t && t.simulate === 'status_timeout') throw timeout('getStatus');
    if (t && t.simulate === 'status_error') throw new ProviderError('invalid_response', 'mock bank status API returned an error', { uncertain: false });
    return toResult(t);
  },

  async refund(ctx, { payment, amount }) {
    authenticate(ctx);
    const t = await one(null, `UPDATE payment_mock_gateway_transactions
         SET refunded_amd = refunded_amd + $2,
             status = CASE WHEN refunded_amd + $2 >= amount_amd THEN 'refunded' ELSE 'partially_refunded' END, updated_at = now()
       WHERE bank_payment_id = $1 AND status IN ('paid','partially_refunded') AND refunded_amd + $2 <= amount_amd RETURNING *`,
    [payment.provider_payment_id, amount]);
    if (!t) throw new ProviderError('rejected', 'mock bank: refund not possible for this transaction/amount', { code: 'REFUND_NOT_ALLOWED' });
    return { providerRefundId: `RF-${crypto.randomBytes(5).toString('hex').toUpperCase()}`, raw: { bank_status: t.status, refunded: t.refunded_amd } };
  },

  /** Verifies a bank notification. Returns only identifiers — the outcome is always re-read via getStatus. */
  parseCallback(body, { secrets }) {
    const b = body || {};
    const expected = secrets.webhookSecret ? signNotification(secrets.webhookSecret, b) : '';
    const given = String(b.signature || '');
    const signatureValid = !!expected && given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    return {
      paymentRef: String(b.merchant_order_id || ''), providerPaymentId: String(b.bank_payment_id || ''), signatureValid,
      eventType: String(b.event || 'notification').slice(0, 40), timestamp: Number(b.ts) || null,
      providerEventId: `${b.bank_payment_id}:${b.event}:${b.nonce}`,
      allow: ['bank_payment_id', 'merchant_order_id', 'event', 'ts', 'nonce'],
    };
  },
};
