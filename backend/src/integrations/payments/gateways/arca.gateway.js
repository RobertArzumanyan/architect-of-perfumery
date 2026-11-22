'use strict';
/**
 * ArCa-compatible payment gateway (banks of the ArCa network) — adapter PLACEHOLDER (not implemented on purpose).
 *
 * ArCa's merchant API documentation is provided by the acquiring bank; no verified official specification was
 * available while building this system (public third-party plugins disagree even on the host names), and the task
 * forbids inventing endpoints, fields or signature schemes. Same contract as ameriabank.gateway.js: credentials can
 * be stored (encrypted), but every network operation refuses with "not implemented" and the adapter cannot be
 * activated for checkout until it is written against the official documentation.
 */
const { notImplemented } = require('./errors');

module.exports = {
  key: 'arca',
  label: 'ArCa-compatible gateway',
  description: 'Payment gateway of an ArCa member bank. Requires the official merchant API documentation from your acquiring bank.',
  implemented: false,
  modes: ['test', 'production'],
  supportsRefund: true,
  supportsConnectivityTest: true,
  fields: [
    { name: 'acquiringBank', label: 'Acquiring bank', secret: false, required: true, help: 'e.g. ACBA, Ardshinbank, Inecobank…' },
    { name: 'username', label: 'API username', secret: false, required: true },
    { name: 'password', label: 'API password', secret: true, required: true },
    { name: 'merchantId', label: 'Merchant ID', secret: false, required: false },
    { name: 'terminalId', label: 'Terminal ID', secret: false, required: false },
  ],
  async initPayment() { throw notImplemented('ArCa gateway'); },
  async getStatus() { throw notImplemented('ArCa gateway'); },
  async refund() { throw notImplemented('ArCa gateway'); },
  async testConnection() { throw notImplemented('ArCa gateway'); },
};
