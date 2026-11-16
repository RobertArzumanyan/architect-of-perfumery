'use strict';
const v = require('./checkout.validators');
const service = require('./checkout.service');
const payments = require('../payments/payments.service');
const idempotency = require('../../middleware/idempotency');
const limits = require('../../middleware/rateLimit');
const { E } = require('../../utils/errors');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Checkout', { mountPath: '/checkout' });

api.get('/quote', { summary: 'Checkout quote with delivery fee (42 Checkout). Returns pricingHash to send back with the order.', auth: 'optional', query: v.quote },
  async (req, res) => res.json(await service.quote(req, req.query)));

api.post('/orders', {
  summary: 'Place the order (T3): re-prices on locked stock, holds stock incl. free gifts, returns the payment action',
  description: 'Returns 409 PRICING_CHANGED (with the new quote) if anything changed since the quote, 409 OUT_OF_STOCK, 503 PAYMENT_METHOD_NOT_CONFIGURED.',
  auth: 'optional', body: v.createOrder, idempotent: true, middleware: [limits.checkout, idempotency('checkout')],
}, async (req, res) => res.status(201).json(await service.createOrder(req, req.body, req.get('idempotency-key'))));

api.post('/orders/:number/retry-payment', { summary: '44 Payment failed → "Try again" while the stock hold is valid', auth: 'optional', params: v.orderNumber, body: v.retry, status: 200 },
  async (req, res) => res.json(await service.retryPayment(req, req.params.number, req.body && req.body.paymentMethod)));

api.get('/orders/:number/status', { summary: 'Order/payment status for 43/44 pages and app polling (guests pass ?email=)', auth: 'optional', params: v.orderNumber, query: v.statusQuery },
  async (req, res) => {
    const s = await payments.publicStatus(req.params.number, req, req.query.email);
    if (!s) throw E.notFound('ORDER_NOT_FOUND');
    res.set('Cache-Control', 'no-store').json(s);
  });

module.exports = api.router;
