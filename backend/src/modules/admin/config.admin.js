'use strict';
/** A6 Notifications, A8 Payment settings, A9 Delivery settings (+ gift wrap), audit log, integrity checks. */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const integrity = require('../../jobs/integrity.job');
const providers = require('../../integrations/payments');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

function register(api, { upload }) {
  // A6 Notifications (admin feed + email templates)
  const N = { permission: 'notifications.manage' };
  api.get('/notifications', { summary: 'A6 Admin notifications feed', auth: N, query: listQuery }, async (req, res) => {
    const total = await one(null, 'SELECT COUNT(*)::int AS n FROM admin_notifications');
    res.json({ ...page(await many(null, 'SELECT * FROM admin_notifications ORDER BY created_at DESC LIMIT $1 OFFSET $2', [req.query.page_size, offset(req.query)]), total.n, req.query),
      unread: (await one(null, 'SELECT COUNT(*)::int AS n FROM admin_notifications WHERE read_at IS NULL')).n });
  });
  api.post('/notifications/:id/read', { summary: 'Mark admin notification read', auth: N, params: idParam, status: 204 }, async (req, res) => {
    await q(null, 'UPDATE admin_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1', [req.params.id]); res.status(204).end();
  });
  api.get('/notification-templates', { summary: 'Email / in-app templates (EN/HY)', auth: N }, async (_req, res) => res.json({ items: await many(null, `
    SELECT t.id, t.key, t.channel, t.is_active, COALESCE(json_object_agg(x.locale, json_build_object('subject', x.subject, 'body', x.body)) FILTER (WHERE x.locale IS NOT NULL), '{}') AS translations
      FROM notification_templates t LEFT JOIN notification_template_translations x ON x.template_id = t.id GROUP BY t.id ORDER BY t.key`) }));
  api.patch('/notification-templates/:id', { summary: 'Edit a template', auth: N, params: idParam,
    body: z.object({ is_active: z.boolean().optional(), translations: z.object({ en: z.object({ subject: z.string().max(200).optional(), body: z.string().max(20000) }).optional(), hy: z.object({ subject: z.string().max(200).optional(), body: z.string().max(20000) }).optional(), ru: z.object({ subject: z.string().max(200).optional(), body: z.string().max(20000) }).optional() }).optional() }) }, async (req, res) => {
    await withTransaction(async (c) => {
      if (req.body.is_active != null) await q(c, 'UPDATE notification_templates SET is_active = $2 WHERE id = $1', [req.params.id, req.body.is_active]);
      for (const [l, t] of Object.entries(req.body.translations || {})) if (t) await q(c, `INSERT INTO notification_template_translations (template_id, locale, subject, body) VALUES ($1,$2,$3,$4)
          ON CONFLICT (template_id, locale) DO UPDATE SET subject = EXCLUDED.subject, body = EXCLUDED.body`, [req.params.id, l, t.subject || null, t.body]);
      await audit.log(c, { actorId: req.user.id, action: 'template.update', entity: 'notification_templates', entityId: req.params.id, ip: req.ip });
    });
    res.status(204).end();
  });

  // A8 Payment methods on/off (card gateway credentials: payments.admin.js, encrypted; Idram: environment)
  const PAY = { permission: 'payments.manage' };
  api.get('/settings/payments', { summary: 'A8 Payment methods: enabled flag, public config, whether credentials are present', auth: PAY }, async (_req, res) => {
    const rows = await many(null, 'SELECT provider, is_enabled, public_config, updated_at FROM payment_settings ORDER BY provider');
    const items = await Promise.all(rows.map(async (r) => ({ ...r, ready: r.provider === 'cod' ? true : await providers.isAvailable(providers.forMethod(r.provider === 'idram' ? 'idram' : 'card')) })));
    res.json({ items });
  });
  api.patch('/settings/payments/:provider', { summary: 'Enable / disable a payment method; edit non-secret config (e.g. Merchant ID shown in A8)', auth: PAY,
    params: z.object({ provider: z.enum(['cod', 'idram', 'card_gateway']) }), body: z.object({ is_enabled: z.boolean().optional(), public_config: z.record(z.string().max(200)).optional() }) }, async (req, res) => {
    const banned = Object.keys(req.body.public_config || {}).filter((k) => /secret|password|key|token/i.test(k));
    if (banned.length) throw E.badRequest('SECRETS_NOT_ALLOWED_HERE', { keys: banned });
    const r = await one(null, `INSERT INTO payment_settings (provider, is_enabled, public_config, updated_by) VALUES ($1, COALESCE($2::boolean,false), COALESCE($3::jsonb,'{}'::jsonb), $4)
      ON CONFLICT (provider) DO UPDATE SET is_enabled = COALESCE($2::boolean, payment_settings.is_enabled), public_config = COALESCE($3::jsonb, payment_settings.public_config), updated_by = $4, updated_at = now() RETURNING *`,
    [req.params.provider, req.body.is_enabled ?? null, req.body.public_config ?? null, req.user.id]);
    await audit.log(null, { actorId: req.user.id, action: 'payments.settings', entity: 'payment_settings', entityId: req.params.provider, diff: req.body, ip: req.ip });
    res.json(r);
  });

  // A9 Delivery settings + gift wrap options
  const D = { permission: 'delivery.manage' };
  api.get('/settings/delivery', { summary: 'A9 Delivery methods and gift-wrap options', auth: D }, async (_req, res) => res.json({
    methods: await many(null, `SELECT d.*, COALESCE(json_object_agg(t.locale, json_build_object('name', t.name, 'info', t.info)) FILTER (WHERE t.locale IS NOT NULL), '{}') AS translations
                                 FROM delivery_methods d LEFT JOIN delivery_method_translations t ON t.delivery_method_id = d.id GROUP BY d.id ORDER BY d.sort`),
    giftWrapOptions: await many(null, `SELECT g.*, COALESCE(json_object_agg(t.locale, json_build_object('name', t.name, 'description', t.description)) FILTER (WHERE t.locale IS NOT NULL), '{}') AS translations
                                         FROM gift_wrap_options g LEFT JOIN gift_wrap_option_translations t ON t.gift_wrap_option_id = g.id GROUP BY g.id ORDER BY g.sort`),
  }));
  api.patch('/settings/delivery/:id', { summary: 'A9 Edit delivery price / free-delivery threshold / active', auth: D, params: idParam,
    body: z.object({ price_amd: z.number().int().min(0).optional(), free_from_amd: z.number().int().min(0).nullable().optional(), is_active: z.boolean().optional(),
      translations: z.object({ en: z.object({ name: z.string(), info: z.string().nullable().optional() }).optional(), hy: z.object({ name: z.string(), info: z.string().nullable().optional() }).optional(), ru: z.object({ name: z.string(), info: z.string().nullable().optional() }).optional() }).optional() }) }, async (req, res) => {
    const r = await withTransaction(async (c) => {
      const d = await one(c, `UPDATE delivery_methods SET price_amd = COALESCE($2, price_amd), free_from_amd = CASE WHEN $3::boolean THEN $4 ELSE free_from_amd END,
                                is_active = COALESCE($5, is_active) WHERE id = $1 RETURNING *`, [req.params.id, req.body.price_amd ?? null, 'free_from_amd' in req.body, req.body.free_from_amd ?? null, req.body.is_active ?? null]);
      if (!d) throw E.notFound('DELIVERY_METHOD_NOT_FOUND');
      for (const [l, t] of Object.entries(req.body.translations || {})) if (t) await q(c, `INSERT INTO delivery_method_translations (delivery_method_id, locale, name, info) VALUES ($1,$2,$3,$4)
          ON CONFLICT (delivery_method_id, locale) DO UPDATE SET name = EXCLUDED.name, info = EXCLUDED.info`, [d.id, l, t.name, t.info ?? null]);
      await audit.log(c, { actorId: req.user.id, action: 'delivery.update', entity: 'delivery_methods', entityId: d.id, diff: req.body, ip: req.ip });
      return d;
    });
    res.json(r);
  });
  api.patch('/gift-wrap-options/:id', { summary: 'Edit a gift-wrap option (price, active, theme) — D10', auth: D, params: idParam,
    body: z.object({ price_amd: z.number().int().min(0).optional(), is_active: z.boolean().optional(), theme: z.enum(['any', 'christmas']).optional() }) }, async (req, res) => {
    const r = await one(null, 'UPDATE gift_wrap_options SET price_amd = COALESCE($2, price_amd), is_active = COALESCE($3, is_active), theme = COALESCE($4, theme) WHERE id = $1 RETURNING *',
      [req.params.id, req.body.price_amd ?? null, req.body.is_active ?? null, req.body.theme ?? null]);
    if (!r) throw E.notFound('GIFT_WRAP_NOT_FOUND');
    await audit.log(null, { actorId: req.user.id, action: 'giftwrap.update', entity: 'gift_wrap_options', entityId: r.id, diff: req.body, ip: req.ip });
    res.json(r);
  });

  // Media library (used by A3/A4 and product images)
  api.post('/media', { summary: 'Upload an image to the media library (multipart "file")', auth: { permission: 'content.manage' }, middleware: upload.single('file') }, async (req, res) => {
    if (!req.file) throw E.badRequest('FILE_REQUIRED');
    res.status(201).json(await require('./media.service').storeImage(req.file, req.user.id, { altEn: req.body.alt_en, altHy: req.body.alt_hy }));
  });
  api.get('/media', { summary: 'Media library', auth: { permission: 'content.manage' }, query: listQuery }, async (req, res) => {
    const total = await one(null, 'SELECT COUNT(*)::int AS n FROM media');
    res.json(page(await many(null, 'SELECT * FROM media ORDER BY id DESC LIMIT $1 OFFSET $2', [req.query.page_size, offset(req.query)]), total.n, req.query));
  });

  // Audit log and integrity
  api.get('/audit-log', { summary: 'Audit log of admin and system actions', auth: { permission: 'settings.manage' }, query: listQuery.extend({ entity: z.string().max(60).optional() }) }, async (req, res) => {
    const params = []; let W = 'true';
    if (req.query.entity) { params.push(req.query.entity); W = 'a.entity = $1'; }
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM audit_log a WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    res.json(page(await many(null, `SELECT a.*, u.email AS actor_email FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id WHERE ${W} ORDER BY a.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params), total.n, req.query));
  });
  api.get('/integrity', { summary: 'Run the integrity checks of Phase 2 §O.4 now', auth: { permission: 'settings.manage' } }, async (_req, res) => res.json(await integrity.run()));
}

module.exports = { register };
