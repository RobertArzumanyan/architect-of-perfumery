'use strict';
/**
 * DEVELOPMENT/TEST-ONLY simulated card provider, so the success (43) and failure (44) flows and the
 * callback pipeline can be exercised end-to-end before bank credentials exist. Refused at boot when
 * NODE_ENV=production (config/env.js). It goes through exactly the same callback handler, signature
 * check, dedupe and state machine as a real provider.
 */
const crypto = require('crypto');
const env = require('../../config/env');
const { redact, sha256 } = require('./redact');

const SECRET = crypto.createHash('sha256').update(`sandbox:${env.DATABASE_URL}`).digest('hex'); // per-install, not a credential
const ALLOW = ['payment_id', 'event_id', 'outcome', 'amount', 'currency', 'card_last4'];
const sign = (p) => crypto.createHmac('sha256', SECRET).update(`${p.payment_id}|${p.event_id}|${p.outcome}|${p.amount}|${p.currency}`).digest('hex');

module.exports = {
  key: 'card_gateway',
  isConfigured: () => env.PAYMENT_SANDBOX_ENABLED && !env.isProd,
  async createPayment({ payment }) {
    return { type: 'redirect', url: `${env.PUBLIC_API_URL}/api/v1/payments/sandbox/${payment.id}` };
  },
  sign,
  parseCallback(body) {
    const given = String(body.signature || '');
    const expected = sign(body);
    return {
      provider: 'card_gateway', kind: 'result', paymentId: Number(body.payment_id), outcome: body.outcome,
      amount: Number(body.amount), currency: body.currency,
      signatureValid: given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected)),
      providerEventId: `${body.event_id}:${body.outcome}`, providerPaymentId: `SBX-${body.payment_id}`,
      cardLast4: body.card_last4, payloadRedacted: redact(body, ALLOW), payloadSha256: sha256(body),
    };
  },
};
