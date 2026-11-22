'use strict';
/**
 * Provider callbacks. These endpoints are called by payment providers (no session, no CSRF);
 * authenticity comes from the provider signature/checksum verified in the adapter.
 * Request bodies of these routes are never logged (config/logger.js + app.js).
 */
const express = require('express');
const service = require('./payments.service');
const crypto = require('crypto');
const providers = require('../../integrations/payments');
const gateways = require('../../integrations/payments/gateways');
const lifecycle = require('./lifecycle.service');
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
  if (!(await idram.isConfigured())) return res.status(503).type('text/plain').send('NOT CONFIGURED');
  const ev = await idram.parseCallback(req.body);
  if (ev.kind === 'precheck') {
    const p = await one(null, "SELECT amount_amd FROM payments WHERE id = $1 AND provider = 'idram' AND status IN ('created','pending')", [ev.paymentId]);
    return res.type('text/plain').send(ev.signatureValid && p && p.amount_amd === ev.amount ? 'OK' : 'FAIL');
  }
  const out = await service.handleResult(ev);
  res.status(out.httpStatus).type('text/plain').send(out.status === 'rejected' ? 'FAIL' : 'OK');
}));

// Card gateway notifications (server-to-server). The signature is checked by the gateway adapter, replays are
// absorbed by UNIQUE(provider, provider_event_id), and the outcome is ALWAYS re-read from the bank (verifyPayment).
r.post('/card/callback/:gateway', limits.paymentCallback, express.json({ limit: '20kb' }), form, asyncHandler(async (req, res) => {
  const out = await lifecycle.handleCallback(String(req.params.gateway).slice(0, 32), req.body);
  res.status(out.httpStatus).json({ ok: out.httpStatus === 200, result: out.result });
}));

// Customer's browser returns from the bank's hosted page. Nothing is trusted: verify, then redirect to 43/44/pending.
r.get('/return/:ref', limits.paymentCallback, asyncHandler(async (req, res) => {
  const url = await lifecycle.handleReturn(req.params.ref);
  if (!url) return res.status(404).type('text/plain').send('Unknown payment');
  res.set('Cache-Control', 'no-store').redirect(303, url);
}));

/* ---------------- DEV/TEST ONLY: the mock bank's hosted payment page (disabled in production) ---------------- */
const mockEnabled = () => gateways.mock.available();
const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

r.get('/mock-bank/:bankId', asyncHandler(async (req, res) => {
  if (!mockEnabled()) return res.status(404).end();
  const t = await one(null, 'SELECT * FROM payment_mock_gateway_transactions WHERE bank_payment_id = $1', [String(req.params.bankId)]);
  if (!t) return res.status(404).type('text/plain').send('Unknown transaction');
  const done = t.status !== 'created';
  const btn = (action, label, style) => `<form method="post" action="/api/v1/payments/mock-bank/${esc(t.bank_payment_id)}/complete"><input type="hidden" name="action" value="${action}"><button data-action="${action}" style="${style}">${label}</button></form>`;
  res.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(env.PUBLIC_WEB_URL).origin}`)
    .set('Cache-Control', 'no-store')
    .type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mock Bank · Secure payment</title>
<body style="margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#eef1f5;color:#1b2430">
<div style="background:#0f2a4a;color:#fff;padding:14px 24px;font-weight:600;letter-spacing:.02em">MOCK BANK · TEST ENVIRONMENT <span style="opacity:.6;font-weight:400">— no real money</span></div>
<main style="max-width:440px;margin:40px auto;background:#fff;border-radius:12px;box-shadow:0 10px 40px rgba(15,42,74,.12);padding:28px">
<p style="margin:0 0 4px;color:#5b6675;font-size:13px">Merchant · ${esc(t.merchant_id)}</p>
<h1 style="margin:0 0 6px;font-size:20px">${esc(t.description || 'Payment')}</h1>
<p style="margin:0 0 20px;font-size:28px;font-weight:700" data-testid="mock-amount">${Number(t.amount_amd).toLocaleString('en-US').replace(/,/g, ' ')} ${esc(t.currency)}</p>
<p style="font-size:13px;color:#5b6675;margin:0 0 18px">Test card •••• 4242 · Card data is entered only on the bank page; the shop never receives it.</p>
${done ? `<p data-testid="mock-done">This transaction is already ${esc(t.status)}.</p>` : `<div style="display:grid;gap:10px">
${btn('pay', 'Pay', 'width:100%;padding:12px;border:0;border-radius:8px;background:#0f7a4a;color:#fff;font-size:15px;font-weight:600;cursor:pointer')}
${btn('decline', 'Simulate declined card', 'width:100%;padding:12px;border:1px solid #c9d1db;border-radius:8px;background:#fff;color:#a12626;font-size:15px;cursor:pointer')}
${btn('cancel', 'Cancel and return to the shop', 'width:100%;padding:12px;border:1px solid #c9d1db;border-radius:8px;background:#fff;color:#1b2430;font-size:15px;cursor:pointer')}
</div>`}
</main></body></html>`);
}));

r.post('/mock-bank/:bankId/complete', form, asyncHandler(async (req, res) => {
  if (!mockEnabled()) return res.status(404).end();
  const next = { pay: 'paid', decline: 'declined', cancel: 'cancelled' }[req.body && req.body.action];
  if (!next) return res.status(400).type('text/plain').send('Unknown action');
  // Bank side: the customer acts on the hosted page (only once).
  const t = await one(null, `UPDATE payment_mock_gateway_transactions SET status = $2, updated_at = now()
                             WHERE bank_payment_id = $1 AND status = 'created' RETURNING *`, [String(req.params.bankId), next])
    || await one(null, 'SELECT * FROM payment_mock_gateway_transactions WHERE bank_payment_id = $1', [String(req.params.bankId)]);
  if (!t) return res.status(404).end();
  // The bank notifies the merchant server-to-server (signed), as a real acquirer would …
  const acct = gateways.mock.BANK_ACCOUNTS[t.merchant_id];
  if (acct && t.callback_url) {
    const n = { bank_payment_id: t.bank_payment_id, merchant_order_id: t.merchant_order_id, event: t.status, ts: Math.floor(Date.now() / 1000), nonce: crypto.randomBytes(6).toString('hex') };
    await lifecycle.handleCallback('mock', { ...n, signature: gateways.mock.signNotification(acct.webhookSecret, n) }).catch(() => null);
  }
  // … and sends the customer back to the shop's return URL.
  res.redirect(303, t.return_url);
}));

registry.registerPath({ method: 'post', path: '/payments/idram/result', tags: ['Payments (provider callbacks)'], summary: 'Idram pre-check and result callback (form-encoded, checksum-verified)', responses: { 200: { description: 'OK / FAIL (text)' } } });
registry.registerPath({ method: 'post', path: '/payments/card/callback/{gateway}', tags: ['Payments (provider callbacks)'], summary: 'Card gateway notification: signature-checked, replay-protected, outcome re-verified with the bank', responses: { 200: { description: 'Processed', content: { 'application/json': { schema: z.object({ ok: z.boolean(), result: z.string() }) } } } } });
registry.registerPath({ method: 'get', path: '/payments/return/{ref}', tags: ['Payments (provider callbacks)'], summary: 'Customer return from the bank page: verifies the payment, then redirects to the result page', responses: { 303: { description: 'Redirect to the storefront result page' } } });

module.exports = r;
