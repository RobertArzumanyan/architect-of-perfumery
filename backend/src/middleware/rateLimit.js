'use strict';
const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const make = (windowMs, limit) => rateLimit({
  windowMs,
  limit: env.isTest ? 10_000 : limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    error: { code: 'RATE_LIMITED', message_key: 'errors.rate_limited', message: 'Too many requests' },
  }),
});

module.exports = {
  global: make(60_000, 600),          // per IP, all API routes
  auth: make(15 * 60_000, 20),        // login / register / forgot-password
  checkout: make(60_000, 20),         // order creation
  paymentCallback: make(60_000, 300), // provider callbacks (bursty retries)
};
