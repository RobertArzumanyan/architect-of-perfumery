'use strict';
const pino = require('pino');
const env = require('./env');

/** Paths that must never reach a log line (Phase 2 §I.4). */
const REDACT = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.token',
  '*.secret',
  '*.signature',
  '*.cardNumber',
  '*.card_number',
  '*.cvv',
  '*.cvc',
  '*.pan',
  '*.code',
  // payment gateway credentials (Admin → Payment settings)
  '*.secrets',
  '*.secrets_ciphertext',
  '*.apiKey',
  '*.api_key',
  '*.apiPassword',
  '*.api_password',
  '*.privateKey',
  '*.webhookSecret',
  'req.body.secrets',
];

const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: { paths: REDACT, censor: '[redacted]' },
  base: { service: 'aop-api' },
});

module.exports = logger;
