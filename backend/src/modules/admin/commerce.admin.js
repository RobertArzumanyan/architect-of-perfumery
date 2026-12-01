'use strict';
/** 99 Gift cards, A2 Discounts / Promo codes, and "Promotional Campaigns" (Buy 5 Get 1) required by the brief. */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const outbox = require('../../services/outbox');
const engine = require('../pricing/promotion.engine');
const promotions = require('../promotions/promotions.service');
const inventory = require('../inventory/inventory.service');
const { E } = require('../../utils/errors');
const { sha256, giftCardCode, normalizeGiftCode } = require('../../utils/crypto');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const GC = { permission: 'giftcards.manage' };
const PR = { permission: 'promotions.manage' };

const promoBody = z.object({
  name: z.string().trim().min(1).max(200), is_enabled: z.boolean().default(false),
  starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }),
  buy_qty: z.number().int().min(1).max(50).default(5), get_qty: z.number().int().min(1).max(10).default(1),
  count_mode: z.enum(['units', 'distinct_products']).default('units'), repeatable: z.boolean().default(true),
  max_free_per_order: z.number().int().min(1).nullable().optional(),
  gift_selection_rule: z.enum(['cheapest_in_cart', 'cheapest_in_group', 'designated']).default('cheapest_in_group'),
  out_of_stock_behaviour: z.enum(['substitute', 'no_gift']).default('no_gift'), stack_with_promo_codes: z.boolean().default(false),
  translations: z.object(Object.fromEntries(['en', 'hy', 'ru'].map((l) => [l, z.object({ title: z.string().max(200), banner_text_locked: z.string().max(400).nullable(),
    banner_text_unlocked: z.string().max(400).nullable(), terms_text: z.string().max(4000).nullable() }).partial().optional()]))).optional(),
});
const PROMO_COLS = ['name', 'is_enabled', 'starts_at', 'ends_at', 'buy_qty', 'get_qty', 'count_mode', 'repeatable', 'max_free_per_order', 'gift_selection_rule', 'out_of_stock_behaviour', 'stack_with_promo_codes'];

async function promoDetail(id) {
  const p = await one(null, 'SELECT * FROM promotions WHERE id = $1', [id]);
  if (!p) throw E.notFound('PROMOTION_NOT_FOUND');
  const [tr, products, collections, categories, excluded, gifts] = await Promise.all([
    many(null, 'SELECT * FROM promotion_translations WHERE promotion_id = $1', [id]),
    many(null, 'SELECT product_id, variant_id FROM promotion_eligible_products WHERE promotion_id = $1 ORDER BY product_id, variant_id NULLS FIRST', [id]),
    many(null, 'SELECT collection_id FROM promotion_eligible_collections WHERE promotion_id = $1', [id]),
    many(null, 'SELECT category_id FROM promotion_eligible_categories WHERE promotion_id = $1', [id]),
    many(null, 'SELECT variant_id FROM promotion_excluded_variants WHERE promotion_id = $1', [id]),
    many(null, 'SELECT variant_id, sort FROM promotion_gift_variants WHERE promotion_id = $1 ORDER BY sort', [id]),
  ]);
  return { ...p, translations: Object.fromEntries(tr.map(({ promotion_id: _, locale, ...t }) => [locale, t])),
    eligibility: { products: products.map((r) => ({ productId: r.product_id, variantId: r.variant_id })), collectionIds: collections.map((r) => r.collection_id),
      categoryIds: categories.map((r) => r.category_id), excludedVariantIds: excluded.map((r) => r.variant_id) },
    giftVariants: gifts.map((g) => ({ variantId: g.variant_id, sort: g.sort })) };
}

async function saveTranslations(c, id, translations) {
  for (const [locale, t] of Object.entries(translations || {})) {
    if (!t) continue;
    await q(c, `INSERT INTO promotion_translations (promotion_id, locale, title, banner_text_locked, banner_text_unlocked, terms_text)
                VALUES ($1,$2,COALESCE($3,''),$4,$5,$6) ON CONFLICT (promotion_id, locale) DO UPDATE SET
                title = COALESCE($3, promotion_translations.title), banner_text_locked = COALESCE($4, promotion_translations.banner_text_locked),
                banner_text_unlocked = COALESCE($5, promotion_translations.banner_text_unlocked), terms_text = COALESCE($6, promotion_translations.terms_text)`,
    [id, locale, t.title ?? null, t.banner_text_locked ?? null, t.banner_text_unlocked ?? null, t.terms_text ?? null]);
  }
}

function register(api) {
  // 99 Gift cards
  api.get('/gift-cards', { summary: '99 Gift cards', auth: GC, query: listQuery }, async (req, res) => {
    const params = []; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(g.code_last4 ILIKE $${params.length} OR g.recipient_email ILIKE $${params.length} OR g.recipient_name ILIKE $${params.length})`); }
    if (req.query.status) { params.push(req.query.status); where.push(`g.status = $${params.length}`); }
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM gift_cards g WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT g.id, g.code_last4, g.initial_amd, g.balance_amd, g.status, g.recipient_name, g.recipient_email, g.send_at, g.sent_at, g.expires_at, g.created_at,
        (g.purchase_order_item_id IS NULL) AS issued_manually FROM gift_cards g WHERE ${W} ORDER BY g.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.get('/gift-cards/:id', { summary: 'Gift card detail with ledger', auth: GC, params: idParam }, async (req, res) => {
    const g = await one(null, 'SELECT id, code_last4, initial_amd, balance_amd, status, recipient_name, recipient_email, message, send_at, sent_at, expires_at, created_at FROM gift_cards WHERE id = $1', [req.params.id]);
    if (!g) throw E.notFound('GIFT_CARD_NOT_FOUND');
    res.json({ ...g, ledger: await many(null, 'SELECT t.delta_amd, t.reason, t.created_at, o.order_number FROM gift_card_transactions t LEFT JOIN orders o ON o.id = t.order_id WHERE t.gift_card_id = $1 ORDER BY t.id', [g.id]) });
  });
  api.post('/gift-cards', { summary: 'Issue a gift card manually (code emailed to the recipient, shown once here)', auth: GC,
    body: z.object({ amount: z.number().int().positive(), recipientName: z.string().max(120), recipientEmail: z.string().email(), message: z.string().max(500).optional(),
      designId: z.number().int().positive().optional(), sendEmail: z.boolean().default(true) }) }, async (req, res) => {
    const code = giftCardCode();
    const card = await withTransaction(async (c) => {
      const g = await one(c, `INSERT INTO gift_cards (code_hash, code_last4, initial_amd, balance_amd, design_id, issued_by, recipient_name, recipient_email, message)
                              VALUES ($1,$2,$3,$3,$4,$5,$6,$7,$8) RETURNING id, code_last4, initial_amd, balance_amd`,
      [sha256(normalizeGiftCode(code)), code.slice(-4), req.body.amount, req.body.designId || null, req.user.id, req.body.recipientName, req.body.recipientEmail, req.body.message || null]);
      await q(c, "INSERT INTO gift_card_transactions (gift_card_id, delta_amd, reason, actor_user_id) VALUES ($1,$2,'issue',$3)", [g.id, req.body.amount, req.user.id]);
      if (req.body.sendEmail) await outbox.enqueue(c, { dedupeKey: `gift_card_delivery:${g.id}`, to: req.body.recipientEmail, template: 'gift_card_delivery', locale: req.locale, payload: { code, amount: req.body.amount, recipientName: req.body.recipientName, message: req.body.message } });
      await audit.log(c, { actorId: req.user.id, action: 'giftcard.issue', entity: 'gift_cards', entityId: g.id, diff: { amount: req.body.amount, to: req.body.recipientEmail }, ip: req.ip });
      return g;
    });
    res.status(201).json({ ...card, code }); // the only time the full code is returned
  });
  api.patch('/gift-cards/:id', { summary: 'Void a card or adjust its balance (ledgered)', auth: GC, params: idParam,
    body: z.object({ status: z.enum(['active', 'void']).optional(), adjustBy: z.number().int().optional(), comment: z.string().max(300).optional() }) }, async (req, res) => {
    const g = await withTransaction(async (c) => {
      const cur = await one(c, 'SELECT * FROM gift_cards WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!cur) throw E.notFound('GIFT_CARD_NOT_FOUND');
      if (req.body.adjustBy) {
        const nb = cur.balance_amd + req.body.adjustBy;
        if (nb < 0 || nb > cur.initial_amd) throw E.conflict('BALANCE_OUT_OF_RANGE');
        await q(c, 'UPDATE gift_cards SET balance_amd = $2 WHERE id = $1', [cur.id, nb]);
        await q(c, "INSERT INTO gift_card_transactions (gift_card_id, delta_amd, reason, actor_user_id) VALUES ($1,$2,'manual_adjust',$3)", [cur.id, req.body.adjustBy, req.user.id]);
      }
      if (req.body.status) await q(c, 'UPDATE gift_cards SET status = $2 WHERE id = $1', [cur.id, req.body.status]);
      await audit.log(c, { actorId: req.user.id, action: 'giftcard.update', entity: 'gift_cards', entityId: cur.id, diff: req.body, ip: req.ip });
      return one(c, 'SELECT id, code_last4, initial_amd, balance_amd, status FROM gift_cards WHERE id = $1', [cur.id]);
    });
    res.json(g);
  });

  // A2 Promo codes
  const codeBody = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/), discount_type: z.enum(['percent', 'fixed']), value: z.number().int().positive(),
    starts_at: z.string().datetime({ offset: true }).nullable().optional(), ends_at: z.string().datetime({ offset: true }).nullable().optional(),
    usage_limit: z.number().int().positive().nullable().optional(), per_user_limit: z.number().int().positive().nullable().optional(),
    min_order_amd: z.number().int().min(0).nullable().optional(), is_active: z.boolean().optional() });
  const CODE_COLS = Object.keys(codeBody.shape);
  api.get('/promo-codes', { summary: 'A2 Promo codes (status: active | expired | inactive)', auth: PR, query: listQuery }, async (req, res) => {
    const params = []; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`code ILIKE $${params.length}`); }
    if (req.query.status === 'active') where.push('is_active AND (ends_at IS NULL OR ends_at > now())');
    if (req.query.status === 'expired') where.push('ends_at <= now()');
    if (req.query.status === 'inactive') where.push('NOT is_active');
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM promo_codes WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    res.json(page(await many(null, `SELECT *, (is_active AND (ends_at IS NULL OR ends_at > now())) AS is_current FROM promo_codes WHERE ${W} ORDER BY id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params), total.n, req.query));
  });
  api.post('/promo-codes', { summary: 'A2 "New code"', auth: PR, body: codeBody }, async (req, res) => {
    const cols = CODE_COLS.filter((k) => req.body[k] !== undefined);
    const row = await withTransaction(async (c) => {
      const r = await one(c, `INSERT INTO promo_codes (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, cols.map((k) => req.body[k]));
      await audit.log(c, { actorId: req.user.id, action: 'promo_code.create', entity: 'promo_codes', entityId: r.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.status(201).json(row);
  });
  api.patch('/promo-codes/:id', { summary: 'Edit / deactivate a promo code', auth: PR, params: idParam, body: codeBody.partial() }, async (req, res) => {
    const cols = Object.keys(req.body);
    if (!cols.length) throw E.badRequest('NOTHING_TO_UPDATE');
    const row = await withTransaction(async (c) => {
      const r = await one(c, `UPDATE promo_codes SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(',')} WHERE id = $1 RETURNING *`, [req.params.id, ...cols.map((k) => req.body[k])]);
      if (!r) throw E.notFound('PROMO_CODE_NOT_FOUND');
      await audit.log(c, { actorId: req.user.id, action: 'promo_code.update', entity: 'promo_codes', entityId: r.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.json(row);
  });

  // Promotional Campaigns (Buy 5 Get 1)
  api.get('/promotions', { summary: 'Promotional Campaigns list', auth: PR }, async (_req, res) => res.json({ items: await many(null, `SELECT p.*, (p.is_enabled AND p.starts_at <= now() AND p.ends_at > now()) AS is_running,
      (SELECT COUNT(DISTINCT oi.order_id)::int FROM order_items oi WHERE oi.promotion_id = p.id AND oi.is_promo_gift) AS orders_with_gifts FROM promotions p ORDER BY p.starts_at DESC`) }));
  api.get('/promotions/:id', { summary: 'Campaign detail (rules, eligibility, texts)', auth: PR, params: idParam }, async (req, res) => res.json(await promoDetail(req.params.id)));
  api.post('/promotions', { summary: 'Create a Buy X Get Y campaign', auth: PR, body: promoBody }, async (req, res) => {
    const id = await withTransaction(async (c) => {
      const cols = PROMO_COLS.filter((k) => req.body[k] !== undefined);
      const r = await one(c, `INSERT INTO promotions (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`, [...cols.map((k) => req.body[k]), req.user.id]);
      await saveTranslations(c, r.id, req.body.translations);
      await audit.log(c, { actorId: req.user.id, action: 'promotion.create', entity: 'promotions', entityId: r.id, diff: req.body, ip: req.ip });
      return r.id;
    });
    res.status(201).json(await promoDetail(id));
  });
  api.patch('/promotions/:id', { summary: 'Edit rules / enable / disable (bumps version)', auth: PR, params: idParam, body: promoBody.partial() }, async (req, res) => {
    await withTransaction(async (c) => {
      const cols = PROMO_COLS.filter((k) => req.body[k] !== undefined);
      const r = await one(c, `UPDATE promotions SET ${[...cols.map((k, i) => `${k} = $${i + 2}`), 'version = version + 1'].join(',')} WHERE id = $1 RETURNING id`, [req.params.id, ...cols.map((k) => req.body[k])]);
      if (!r) throw E.notFound('PROMOTION_NOT_FOUND');
      await saveTranslations(c, req.params.id, req.body.translations);
      await audit.log(c, { actorId: req.user.id, action: 'promotion.update', entity: 'promotions', entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.json(await promoDetail(req.params.id));
  });
  api.put('/promotions/:id/eligibility', { summary: 'Set eligible perfumes: products (all volumes or specific), collections, categories, exclusions', auth: PR, params: idParam,
    body: z.object({ products: z.array(z.object({ productId: z.number().int().positive(), variantId: z.number().int().positive().nullable().optional() })).default([]),
      collectionIds: z.array(z.number().int().positive()).default([]), categoryIds: z.array(z.number().int().positive()).default([]),
      excludedVariantIds: z.array(z.number().int().positive()).default([]) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      const id = req.params.id;
      for (const t of ['promotion_eligible_products', 'promotion_eligible_collections', 'promotion_eligible_categories', 'promotion_excluded_variants']) await q(c, `DELETE FROM ${t} WHERE promotion_id = $1`, [id]);
      for (const p of req.body.products) await q(c, 'INSERT INTO promotion_eligible_products (promotion_id, product_id, variant_id) VALUES ($1,$2,$3)', [id, p.productId, p.variantId || null]);
      for (const x of req.body.collectionIds) await q(c, 'INSERT INTO promotion_eligible_collections VALUES ($1,$2)', [id, x]);
      for (const x of req.body.categoryIds) await q(c, 'INSERT INTO promotion_eligible_categories VALUES ($1,$2)', [id, x]);
      for (const x of req.body.excludedVariantIds) await q(c, 'INSERT INTO promotion_excluded_variants VALUES ($1,$2)', [id, x]);
      await q(c, 'UPDATE promotions SET version = version + 1 WHERE id = $1', [id]);
      await audit.log(c, { actorId: req.user.id, action: 'promotion.eligibility', entity: 'promotions', entityId: id, diff: req.body, ip: req.ip });
    });
    res.json(await promoDetail(req.params.id));
  });
  api.put('/promotions/:id/gift-variants', { summary: 'Designated gift perfumes (only for rule "designated", D02)', auth: PR, params: idParam,
    body: z.object({ variantIds: z.array(z.number().int().positive()) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      await q(c, 'DELETE FROM promotion_gift_variants WHERE promotion_id = $1', [req.params.id]);
      for (const [i, v] of req.body.variantIds.entries()) await q(c, 'INSERT INTO promotion_gift_variants VALUES ($1,$2,$3)', [req.params.id, v, i]);
      await q(c, 'UPDATE promotions SET version = version + 1 WHERE id = $1', [req.params.id]);
      await audit.log(c, { actorId: req.user.id, action: 'promotion.gifts', entity: 'promotions', entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.json(await promoDetail(req.params.id));
  });
  api.post('/promotions/:id/preview', { summary: 'Simulator: compute gifts for a hypothetical cart with current prices and stock', auth: PR, params: idParam, status: 200,
    body: z.object({ lines: z.array(z.object({ variantId: z.number().int().positive(), quantity: z.number().int().min(1).max(99) })).min(1) }) }, async (req, res) => {
    const p = await one(null, 'SELECT * FROM promotions WHERE id = $1', [req.params.id]);
    if (!p) throw E.notFound('PROMOTION_NOT_FOUND');
    const ids = req.body.lines.map((l) => l.variantId);
    const variants = await many(null, 'SELECT id, product_id, price_amd FROM product_variants WHERE id = ANY($1)', [ids]);
    const eligible = await promotions.eligibleVariantIds(null, p.id, ids);
    const designated = await many(null, 'SELECT g.variant_id, g.sort, v.product_id, v.price_amd FROM promotion_gift_variants g JOIN product_variants v ON v.id = g.variant_id WHERE g.promotion_id = $1', [p.id]);
    const avail = await inventory.readAvailability(null, [...ids, ...designated.map((d) => d.variant_id)]);
    const lines = req.body.lines.map((l) => { const v = variants.find((x) => x.id === l.variantId); return v && { variantId: v.id, productId: v.product_id, quantity: l.quantity, unitPrice: v.price_amd, eligible: eligible.has(v.id) }; }).filter(Boolean);
    res.json(engine.computeGifts(lines, { id: p.id, version: p.version, buyQty: p.buy_qty, getQty: p.get_qty, repeatable: p.repeatable, maxFreePerOrder: p.max_free_per_order,
      countMode: p.count_mode, giftSelectionRule: p.gift_selection_rule, outOfStockBehaviour: p.out_of_stock_behaviour,
      designatedGiftVariants: designated.map((d) => ({ variantId: d.variant_id, productId: d.product_id, price: d.price_amd, sort: d.sort })) }, avail));
  });
  api.get('/promotions/:id/orders', { summary: 'Orders that received free gifts in this campaign', auth: PR, params: idParam, query: listQuery }, async (req, res) => {
    const total = await one(null, 'SELECT COUNT(DISTINCT order_id)::int AS n FROM order_items WHERE promotion_id = $1 AND is_promo_gift', [req.params.id]);
    const rows = await many(null, `SELECT o.id, o.order_number, o.status, o.total_amd, o.created_at, SUM(oi.quantity)::int AS gift_units, SUM(oi.discount_amd)::bigint AS gift_value,
        json_agg(json_build_object('name', oi.name_snapshot, 'volumeMl', oi.volume_ml, 'value', oi.discount_amd, 'group', oi.promo_group_index) ORDER BY oi.promo_group_index) AS gifts
      FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.promotion_id = $1 AND oi.is_promo_gift
      GROUP BY o.id ORDER BY o.created_at DESC LIMIT $2 OFFSET $3`, [req.params.id, req.query.page_size, offset(req.query)]);
    res.json(page(rows, total.n, req.query));
  });
}

module.exports = { register };
