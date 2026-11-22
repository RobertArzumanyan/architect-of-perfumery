'use strict';
/**
 * Ameriabank vPOS — adapter PLACEHOLDER (not implemented on purpose).
 *
 * The bank sends its vPOS technical documentation and test credentials to the merchant after the internet
 * acquiring agreement. That documentation was not available while building this system, and the task forbids
 * inventing endpoints, request fields, authentication or signature schemes. Therefore this adapter:
 *   - declares the credential fields the bank's onboarding is expected to provide (confirm against the documents),
 *   - lets the administrator store them (encrypted) in Admin → Payment settings,
 *   - refuses every network operation with "not implemented", so it can never be activated for checkout.
 *
 * To finish it (only this file): implement initPayment / getStatus / refund / testConnection (and parseCallback if
 * the bank sends notifications) with ./http.js, per the official documentation, then set `implemented: true` and
 * run the gateway contract tests (backend/tests/integration/payment-gateways.test.js) against the bank's test environment.
 */
const { notImplemented } = require('./errors');

module.exports = {
  key: 'ameriabank',
  label: 'Ameriabank vPOS',
  description: 'Ameriabank internet acquiring (vPOS). Requires the bank\'s official vPOS API documentation before activation.',
  implemented: false,
  modes: ['test', 'production'],
  supportsRefund: true,
  supportsConnectivityTest: true,
  fields: [
    { name: 'clientId', label: 'Client ID', secret: true, required: true, help: 'Issued by Ameriabank with the vPOS credentials.' },
    { name: 'username', label: 'API username', secret: false, required: true },
    { name: 'password', label: 'API password', secret: true, required: true },
    { name: 'merchantId', label: 'Merchant ID', secret: false, required: false, help: 'If listed in your agreement.' },
    { name: 'terminalId', label: 'Terminal ID', secret: false, required: false },
  ],
  async initPayment() { throw notImplemented('Ameriabank vPOS'); },
  async getStatus() { throw notImplemented('Ameriabank vPOS'); },
  async refund() { throw notImplemented('Ameriabank vPOS'); },
  async testConnection() { throw notImplemented('Ameriabank vPOS'); },
};
