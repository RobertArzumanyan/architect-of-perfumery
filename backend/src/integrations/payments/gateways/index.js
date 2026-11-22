'use strict';
/**
 * Card gateway adapter registry. Every adapter implements the same contract:
 *
 *   key, label, description, implemented, modes[], supportsRefund, supportsConnectivityTest,
 *   fields[{ name, label, secret, required, help }]           → drives the Admin form (only relevant fields shown)
 *   testConnection(ctx)                               → { ok, message }
 *   initPayment(ctx, { payment, order, description, returnUrl, callbackUrl, locale })
 *                                                     → { providerPaymentId, redirectUrl, raw }   (hosted payment page)
 *   getStatus(ctx, { payment })                       → { status: pending|paid|failed|cancelled|refunded|partially_refunded|not_found,
 *                                                         amount, currency, providerPaymentId, cardLast4?, refundedAmount?, raw }
 *   refund(ctx, { payment, amount })                  → { providerRefundId, raw }
 *   parseCallback?(body, ctx)                         → { paymentRef, providerPaymentId, signatureValid, providerEventId, timestamp?, allow[] }
 *   ctx = { mode, config (public fields), secrets (decrypted, backend memory only) }
 * Adapters throw ProviderError (./errors.js); `uncertain` errors never decide an outcome.
 * To add another Armenian bank: create <bank>.gateway.js with this contract and register it below.
 */
const mock = require('./mock.gateway');
const ameriabank = require('./ameriabank.gateway');
const arca = require('./arca.gateway');

const ALL = [ameriabank, arca, mock];

/** Adapters offered on this server (the mock bank only where it is enabled: development / test). */
const list = () => ALL.filter((g) => (g.available ? g.available() : true));
const get = (key) => list().find((g) => g.key === key) || null;

module.exports = { list, get, mock };
