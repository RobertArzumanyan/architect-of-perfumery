'use strict';
/**
 * Bank card gateway. BLOCKED on decision D24: the bank/acquirer has not been chosen, so its API,
 * hosted-page vs embedded fields, and signature scheme are unknown. This adapter refuses to run
 * (503 PAYMENT_METHOD_NOT_CONFIGURED) instead of pretending to charge cards. When the bank is
 * chosen, implement createPayment/parseCallback here against its documentation; nothing else in the
 * system changes (Phase 2 §I.3 interface).
 */
const env = require('../../config/env');

module.exports = {
  key: 'card_gateway',
  // Stays false until a real adapter is written for the chosen bank (credentials alone are not enough).
  isConfigured: () => false,
  hasCredentials: () => Boolean(env.CARD_GATEWAY_NAME && env.CARD_GATEWAY_BASE_URL && env.CARD_GATEWAY_USERNAME && env.CARD_GATEWAY_PASSWORD),
  async createPayment() { throw Object.assign(new Error('card gateway not implemented (D24)'), { notConfigured: true }); },
  parseCallback() { return { signatureValid: false, kind: 'result' }; },
};
