'use strict';
/**
 * Validated environment configuration. The process refuses to start on invalid config
 * (fail fast instead of failing on the first request).
 */
require('dotenv').config();
const { z } = require('zod');

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes'].includes(v.toLowerCase())));
const optional = z.string().optional().transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  PUBLIC_WEB_URL: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  DATABASE_LOCK_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: bool.default(false),
  COOKIE_DOMAIN: optional,
  // Reverse proxies in front of the API: false | true (= 1) | number of hops. With a TLS proxy in front of the web
  // container (nginx) use 2, otherwise every customer shares one IP for rate limits (checkout, payment returns).
  TRUST_PROXY: z.union([z.boolean(), z.string()]).default(false)
    .transform((v) => { const t = String(v).trim().toLowerCase(); if (/^\d+$/.test(t)) return Number(t) || false; return ['true', 'yes'].includes(t) ? 1 : false; }),
  UPLOAD_DIR: z.string().default('./uploads'),
  UPLOAD_MAX_MB: z.coerce.number().positive().default(8),
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  MAIL_FROM: z.string().default('Architect of Perfumery <no-reply@example.invalid>'),
  IDRAM_RECEIVER_ID: optional,
  IDRAM_SECRET_KEY: optional,
  IDRAM_PAYMENT_URL: z.string().url().default('https://banking.idram.am/Payment/GetPayment'),
  // Development/test-only simulated card gateway ("mock" adapter + its hosted test page). Refused in production.
  PAYMENT_SANDBOX_ENABLED: bool.default(false),
  // 32-byte key (base64) that encrypts payment gateway credentials saved in Admin → Payment settings.
  // Generate: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  PAYMENT_CONFIG_KEY: optional,
  PAYMENT_HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
const env = parsed.data;

if (env.NODE_ENV === 'production') {
  if (env.PAYMENT_SANDBOX_ENABLED) {
    console.error('PAYMENT_SANDBOX_ENABLED must be false in production.');
    process.exit(1);
  }
  if (env.PAYMENT_CONFIG_KEY && Buffer.from(env.PAYMENT_CONFIG_KEY, 'base64').length !== 32) {
    console.error('PAYMENT_CONFIG_KEY must be 32 random bytes encoded as base64.');
    process.exit(1);
  }
  if (!env.COOKIE_SECURE) {
    console.error('COOKIE_SECURE must be true in production.');
    process.exit(1);
  }
}

env.corsOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
env.isProd = env.NODE_ENV === 'production';
env.isTest = env.NODE_ENV === 'test';

module.exports = env;
