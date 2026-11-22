'use strict';
/**
 * Bank card payments ("Bank card" at checkout). The concrete bank is chosen and configured by an administrator in
 * Admin → Payment settings (gateway adapters in ./gateways, encrypted credentials in payment_gateway_configs).
 * Nothing here depends on environment credentials any more; see modules/payments/lifecycle.service.js for the flow.
 */
module.exports = {
  key: 'card_gateway',
  /** Async: online payments switched on AND an active, implemented, fully configured gateway. */
  async available() {
    return require('../../modules/payments/gatewayConfig.service').cardAvailability();
  },
  async createPayment({ order, payment }) {
    return require('../../modules/payments/lifecycle.service').startCardPayment({ order, payment });
  },
};
