'use strict';
/**
 * Idram merchant integration (Figma 42 / A8). Requires credentials (Phase 2 §I, decision D24/credentials):
 *   IDRAM_RECEIVER_ID (EDP_REC_ACCOUNT), IDRAM_SECRET_KEY.
 * Flow: browser form-POST to Idram → Idram calls our result URL twice: a pre-check (EDP_PRECHECK=YES,
 * we answer "OK" if the bill exists with that amount) and the payment confirmation with EDP_CHECKSUM.
 *
 * IMPORTANT: the checksum field order below follows Idram's merchant documentation as commonly
 * published (MD5 of EDP_REC_ACCOUNT:EDP_AMOUNT:SECRET_KEY:EDP_BILL_NO:EDP_PAYER_ACCOUNT:EDP_TRANS_ID:EDP_TRANS_DATE).
 * It MUST be re-verified against the documentation Idram issues with your merchant account and
 * tested in their sandbox before going live (tracked in docs/decisions/OPEN-DECISIONS.md).
 */
const crypto = require('crypto');
const env = require('../../config/env');
const { redact, sha256 } = require('./redact');

const ALLOW = ['EDP_BILL_NO', 'EDP_REC_ACCOUNT', 'EDP_PAYER_ACCOUNT', 'EDP_AMOUNT', 'EDP_TRANS_ID', 'EDP_TRANS_DATE', 'EDP_PRECHECK'];
const isConfigured = () => Boolean(env.IDRAM_RECEIVER_ID && env.IDRAM_SECRET_KEY);

module.exports = {
  key: 'idram',
  isConfigured,
  async createPayment({ order, payment, locale }) {
    return {
      type: 'form_post',
      url: env.IDRAM_PAYMENT_URL,
      fields: {
        EDP_LANGUAGE: locale === 'hy' ? 'AM' : 'EN',
        EDP_REC_ACCOUNT: env.IDRAM_RECEIVER_ID,
        EDP_DESCRIPTION: `Architect of Perfumery ${order.order_number}`,
        EDP_AMOUNT: String(payment.amount_amd),
        EDP_BILL_NO: String(payment.id),
      },
    };
  },
  /** Returns a normalised event; never trusts anything before the checksum is verified. */
  parseCallback(body) {
    const precheck = body.EDP_PRECHECK === 'YES';
    const base = {
      provider: 'idram', paymentId: Number(body.EDP_BILL_NO), amount: Number(body.EDP_AMOUNT), currency: 'AMD',
      payloadRedacted: redact(body, ALLOW), payloadSha256: sha256(body),
    };
    if (precheck) return { ...base, kind: 'precheck', signatureValid: body.EDP_REC_ACCOUNT === env.IDRAM_RECEIVER_ID };
    const expected = crypto.createHash('md5').update([
      body.EDP_REC_ACCOUNT, body.EDP_AMOUNT, env.IDRAM_SECRET_KEY, body.EDP_BILL_NO,
      body.EDP_PAYER_ACCOUNT, body.EDP_TRANS_ID, body.EDP_TRANS_DATE,
    ].join(':')).digest('hex').toUpperCase();
    const given = String(body.EDP_CHECKSUM || '').toUpperCase();
    return {
      ...base, kind: 'result', outcome: 'paid',
      signatureValid: given.length === 32 && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected)),
      providerEventId: `${body.EDP_TRANS_ID}:paid`, providerPaymentId: String(body.EDP_TRANS_ID || ''),
    };
  },
};
