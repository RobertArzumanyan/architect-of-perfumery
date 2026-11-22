'use strict';
/**
 * Admin — Payment settings (card gateways) and Payment transactions.
 *  payments.manage : configure gateways (credentials are write-only), test, activate, refund
 *  payments.view   : list / inspect transactions, re-verify a payment with the bank
 * There is deliberately NO endpoint to mark an online payment as paid: only the bank's verified status can.
 */
const { one, many } = require('../../database/db');
const cfg = require('../payments/gatewayConfig.service');
const lifecycle = require('../payments/lifecycle.service');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const MANAGE = { permission: 'payments.manage' };
const VIEW = { permission: 'payments.view' };
const gatewayParam = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/) });
const STATUSES = ['created', 'pending', 'processing', 'paid', 'failed', 'cancelled', 'expired', 'refunded', 'partially_refunded'];

function register(api) {
  /* ---------------- Payment settings ---------------- */
  api.get('/payment-gateways', { summary: 'Card gateway settings overview (secrets are never returned — only which fields are set)', auth: MANAGE },
    async (_req, res) => res.set('Cache-Control', 'no-store').json(await cfg.overview()));

  api.put('/payment-gateways/:key', {
    summary: 'Save gateway configuration. Secrets: omit/"" = keep, null = clear, string = replace (stored AES-256-GCM encrypted)',
    auth: MANAGE, params: gatewayParam,
    body: z.object({
      mode: z.enum(['test', 'production']),
      publicConfig: z.record(z.string().max(200)).default({}),
      secrets: z.record(z.union([z.string().max(500), z.null()])).default({}),
    }),
  }, async (req, res) => res.json(await cfg.save(req.params.key, req.body, req.user.id, req.ip)));

  api.post('/payment-gateways/:key/test', { summary: 'Test connectivity / credentials with the gateway (where supported)', auth: MANAGE, params: gatewayParam, status: 200 },
    async (req, res) => res.json(await cfg.testConnection(req.params.key, req.user.id, req.ip)));

  api.post('/payment-gateways/:key/activate', { summary: 'Use this gateway for card payments (requires a passed connection test)', auth: MANAGE, params: gatewayParam, status: 200 },
    async (req, res) => res.json(await cfg.setActive(req.params.key, true, req.user.id, req.ip)));

  api.post('/payment-gateways/:key/deactivate', { summary: 'Stop using this gateway', auth: MANAGE, params: gatewayParam, status: 200 },
    async (req, res) => res.json(await cfg.setActive(req.params.key, false, req.user.id, req.ip)));

  /* ---------------- Payment transactions ---------------- */
  const txQuery = listQuery.extend({
    provider: z.enum(['card_gateway', 'idram', 'cod']).optional(),
    gateway: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/).optional(),
    status: z.enum(STATUSES).optional(),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  api.get('/payments', { summary: 'Payment transactions: search by order number, payment ref, bank transaction id, customer email; filter by provider/gateway/status/date', auth: VIEW, query: txQuery }, async (req, res) => {
    const where = []; const args = [];
    const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
    if (req.query.q) {
      const term = req.query.q.replace(/^#/, '');
      args.push(`%${term}%`); const i = args.length;
      where.push(`(o.order_number ILIKE $${i} OR p.payment_ref::text ILIKE $${i} OR p.provider_payment_id ILIKE $${i} OR o.email ILIKE $${i} OR p.id::text = $${i + 1})`);
      args.push(term);
    }
    if (req.query.provider) add('p.provider = ?', req.query.provider);
    if (req.query.gateway) add('p.gateway = ?', req.query.gateway);
    if (req.query.status) add('p.status = ?', req.query.status);
    if (req.query.date_from) add('p.created_at >= ?::date', req.query.date_from);
    if (req.query.date_to) add("p.created_at < (?::date + interval '1 day')", req.query.date_to);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM payments p JOIN orders o ON o.id = p.order_id ${w}`, args);
    const rows = await many(null, `SELECT p.id, p.payment_ref, p.provider, p.gateway, p.gateway_mode, p.status, p.amount_amd, p.currency, p.refunded_amd,
        p.provider_payment_id, p.card_last4, p.failure_code, p.verified_status, p.verified_at, p.last_verify_error, p.paid_at, p.created_at, p.updated_at,
        o.id AS order_id, o.order_number, o.email, o.status AS order_status, o.payment_status AS order_payment_status
      FROM payments p JOIN orders o ON o.id = p.order_id ${w} ORDER BY p.created_at DESC, p.id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
    [...args, req.query.page_size, offset(req.query)]);
    const counts = await many(null, 'SELECT status, COUNT(*)::int AS n FROM payments GROUP BY status');
    res.json({ ...page(rows, total.n, req.query), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
  });

  api.get('/payments/:id', { summary: 'Transaction detail: verified bank response, events, status history, refunds, audit', auth: VIEW, params: idParam }, async (req, res) => {
    const p = await one(null, `SELECT p.*, o.order_number, o.email, o.status AS order_status, o.payment_status AS order_payment_status, o.total_amd AS order_total_amd,
        o.payment_method, o.created_at AS order_created_at FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1`, [req.params.id]);
    if (!p) throw E.notFound('PAYMENT_NOT_FOUND');
    const [events, history, refunds, auditRows] = await Promise.all([
      many(null, 'SELECT id, provider_event_id, event_type, signature_valid, payload_redacted, processing_result, received_at FROM payment_events WHERE payment_id = $1 ORDER BY id', [p.id]),
      many(null, 'SELECT from_status, to_status, source, note, created_at FROM payment_status_history WHERE payment_id = $1 ORDER BY id', [p.id]),
      many(null, `SELECT r.id, r.amount_amd, r.status, r.provider_refund_id, r.reason, r.failure_message, r.created_at, r.confirmed_at, u.email AS requested_by
                  FROM payment_refunds r LEFT JOIN users u ON u.id = r.requested_by WHERE r.payment_id = $1 ORDER BY r.id`, [p.id]),
      many(null, `SELECT a.action, a.diff, a.created_at, u.email AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
                  WHERE a.entity = 'payments' AND a.entity_id = $1 ORDER BY a.id`, [String(p.id)]),
    ]);
    const { redirect_url: redirectUrl, ...payment } = p;
    res.set('Cache-Control', 'no-store').json({ payment: { ...payment, has_redirect_url: !!redirectUrl }, events, history, refunds, audit: auditRows });
  });

  api.post('/payments/:id/verify', { summary: 'Re-check the payment status with the bank (safe to repeat; never marks paid without the bank)', auth: VIEW, params: idParam, status: 200 }, async (req, res) => {
    const before = await one(null, 'SELECT status FROM payments WHERE id = $1', [req.params.id]);
    if (!before) throw E.notFound('PAYMENT_NOT_FOUND');
    const r = await lifecycle.verifyPayment(req.params.id, { via: 'admin', force: true });
    await audit.log(null, { actorId: req.user.id, action: 'payments.verify', entity: 'payments', entityId: String(req.params.id), ip: req.ip, diff: { before: before.status, after: r.status, bank: r.bankStatus || null, uncertain: !!r.uncertain } });
    res.json(r);
  });

  api.post('/payments/:id/refund', {
    summary: 'Refund through the gateway (full or partial). Recorded as refunded only after the bank confirms it.',
    auth: MANAGE, params: idParam, status: 200,
    body: z.object({ amount: z.number().int().positive().optional(), reason: z.string().trim().max(300).optional() }),
  }, async (req, res) => res.json(await lifecycle.refund(req.params.id, req.body, req.user.id, req.ip)));
}

module.exports = { register };
