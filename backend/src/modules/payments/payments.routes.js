'use strict';
/**
 * Provider callbacks. These endpoints are called by payment providers (no session, no CSRF);
 * authenticity comes from the provider signature/checksum verified in the adapter.
 * Request bodies of these routes are never logged (config/logger.js + app.js).
 */
const express = require('express');
const service = require('./payments.service');
const providers = require('../../integrations/payments');
const { one } = require('../../database/db');
const env = require('../../config/env');
const limits = require('../../middleware/rateLimit');
const asyncHandler = require('../../utils/asyncHandler');
const { registry, z } = require('../../docs/openapi');

const r = express.Router();
const form = express.urlencoded({ extended: false, limit: '20kb' });

// Idram: pre-check (answer "OK" when the bill exists with that amount) and result.
r.post('/idram/result', limits.paymentCallback, form, asyncHandler(async (req, res) => {
  const idram = providers.forCallback('idram');
  if (!idram.isConfigured()) return res.status(503).type('text/plain').send('NOT CONFIGURED');
  const ev = idram.parseCallback(req.body);
  if (ev.kind === 'precheck') {
    const p = await one(null, "SELECT amount_amd FROM payments WHERE id = $1 AND provider = 'idram' AND status IN ('created','pending')", [ev.paymentId]);
    return res.type('text/plain').send(ev.signatureValid && p && p.amount_amd === ev.amount ? 'OK' : 'FAIL');
  }
  const out = await service.handleResult(ev);
  res.status(out.httpStatus).type('text/plain').send(out.status === 'rejected' ? 'FAIL' : 'OK');
}));

// Card gateway (or the dev/test sandbox standing in for it).
r.post('/card/callback', limits.paymentCallback, express.json({ limit: '20kb' }), form, asyncHandler(async (req, res) => {
  const p = providers.forCallback('card_gateway');
  if (!p.isConfigured()) return res.status(503).json({ ok: false });
  const out = await service.handleResult(p.parseCallback(req.body));
  res.status(out.httpStatus).json({ ok: out.status !== 'rejected', result: out.status });
}));

// DEV/TEST ONLY: hosted "payment page" of the sandbox provider (refused in production by config).
r.get('/sandbox/:paymentId', asyncHandler(async (req, res) => {
  if (!providers.sandbox.isConfigured()) return res.status(404).end();
  const pay = await one(null, 'SELECT p.id, p.amount_amd, o.order_number FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1', [Number(req.params.paymentId)]);
  if (!pay) return res.status(404).end();
  const fields = (outcome) => {
    const b = { payment_id: String(pay.id), event_id: `${pay.id}-${Date.now()}`, outcome, amount: String(pay.amount_amd), currency: 'AMD', card_last4: '4242' };
    return Object.entries({ ...b, signature: providers.sandbox.sign(b) }).map(([k, val]) => `<input type="hidden" name="${k}" value="${val}">`).join('');
  };
  // form-action must also allow the storefront origin: the POST below ends in a 303 redirect back to the
  // shop, and browsers apply form-action to the whole redirect chain (blocked otherwise when web ≠ API origin).
  res.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(env.PUBLIC_WEB_URL).origin}; script-src 'unsafe-inline'`)
    .type('html').send(`<!doctype html><meta charset="utf-8"><title>Sandbox payment</title>
<body style="font-family:system-ui;max-width:420px;margin:60px auto;line-height:1.5">
<h1 style="font-size:18px">Sandbox payment (development only)</h1>
<p>Order ${pay.order_number} · ${pay.amount_amd.toLocaleString('en-US').replace(/,/g, ' ')} ֏</p>
<form method="post" action="/api/v1/payments/sandbox/${pay.id}/complete">${fields('paid')}<button>Simulate successful payment</button></form>
<form method="post" action="/api/v1/payments/sandbox/${pay.id}/complete" style="margin-top:12px">${fields('failed')}<button>Simulate failed payment</button></form>
</body>`);
}));

// DEV/TEST ONLY: the sandbox page posts here; same signed pipeline as a real callback, then back to the store.
r.post('/sandbox/:paymentId/complete', form, asyncHandler(async (req, res) => {
  if (!providers.sandbox.isConfigured()) return res.status(404).end();
  await service.handleResult(providers.sandbox.parseCallback(req.body));
  const pay = await one(null, 'SELECT o.order_number, p.status FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1', [Number(req.params.paymentId)]);
  const n = encodeURIComponent((pay ? pay.order_number : '').replace('#', ''));
  res.redirect(303, `${env.PUBLIC_WEB_URL}/checkout/${pay && pay.status === 'paid' ? 'success' : 'failed'}/${n}`);
}));

registry.registerPath({ method: 'post', path: '/payments/idram/result', tags: ['Payments (provider callbacks)'], summary: 'Idram pre-check and result callback (form-encoded, checksum-verified)', responses: { 200: { description: 'OK / FAIL (text)' } } });
registry.registerPath({ method: 'post', path: '/payments/card/callback', tags: ['Payments (provider callbacks)'], summary: 'Card gateway callback (signature-verified, idempotent)', responses: { 200: { description: 'Processed', content: { 'application/json': { schema: z.object({ ok: z.boolean(), result: z.string() }) } } } } });

module.exports = r;
