'use strict';
/** 93 Products, 94 Collections, 95 Categories, 96 Inventory, plus scent families and notes. */
const { one, many, q, withTransaction } = require('../../database/db');
const inventory = require('../inventory/inventory.service');
const audit = require('../../services/audit');
const crud = require('./translated.crud');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const P = { permission: 'products.manage' };
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160);
const productTr = z.object({ name: z.string().max(200), subtitle: z.string().max(200).nullable(), card_text: z.string().max(200).nullable(), short_description: z.string().max(4000).nullable(),
  character_text: z.string().max(4000).nullable(), usage_tips: z.string().max(4000).nullable() }).partial();
const productBody = z.object({
  slug, status: z.enum(['draft', 'active', 'archived']).default('draft'),
  gender: z.enum(['women', 'men', 'unisex']).nullable().optional(), concentration: z.string().max(40).nullable().optional(),
  scent_family_id: z.number().int().positive().nullable().optional(), intensity: z.enum(['light', 'medium', 'dense']).nullable().optional(),
  longevity_pct: z.number().int().min(0).max(100).nullable().optional(), intensity_pct: z.number().int().min(0).max(100).nullable().optional(),
  is_new: z.boolean().optional(), is_bestseller: z.boolean().optional(), is_gift_suggestion: z.boolean().optional(), is_placeholder: z.boolean().optional(),
  translations: z.object({ en: productTr.optional(), hy: productTr.optional(), ru: productTr.optional() }).optional(),
  categoryIds: z.array(z.number().int().positive()).optional(), collectionIds: z.array(z.number().int().positive()).optional(),
  notes: z.array(z.object({ noteId: z.number().int().positive(), tier: z.enum(['top', 'heart', 'base']) })).optional(),
});
const variantBody = z.object({ volume_ml: z.number().int().positive(), sku: z.string().trim().min(1).max(60), price_amd: z.number().int().min(0),
  compare_at_price_amd: z.number().int().min(0).nullable().optional(), is_active: z.boolean().optional(), initial_stock: z.number().int().min(0).optional() });

const PRODUCT_COLS = ['slug', 'status', 'gender', 'concentration', 'scent_family_id', 'intensity', 'longevity_pct', 'intensity_pct', 'is_new', 'is_bestseller', 'is_gift_suggestion', 'is_placeholder'];

async function saveRelations(c, id, b) {
  for (const [locale, t] of Object.entries(b.translations || {})) {
    if (!t) continue;
    const cols = Object.keys(t);
    if (!cols.length) continue;
    const existing = await one(c, 'SELECT 1 FROM product_translations WHERE product_id = $1 AND locale = $2', [id, locale]);
    if (!existing && !t.name) throw E.validation([{ in: 'body', path: `translations.${locale}.name`, code: 'required', message: 'name required' }]);
    await q(c, `INSERT INTO product_translations (product_id, locale, ${cols.join(',')}) VALUES ($1,$2,${cols.map((_, i) => `$${i + 3}`).join(',')})
                ON CONFLICT (product_id, locale) DO UPDATE SET ${cols.map((col) => `${col} = EXCLUDED.${col}`).join(',')}`, [id, locale, ...cols.map((k) => t[k])]);
  }
  if (b.categoryIds) { await q(c, 'DELETE FROM product_categories WHERE product_id = $1', [id]); for (const cid of b.categoryIds) await q(c, 'INSERT INTO product_categories VALUES ($1,$2)', [id, cid]); }
  if (b.collectionIds) { await q(c, 'DELETE FROM product_collections WHERE product_id = $1', [id]); for (const [i, cid] of b.collectionIds.entries()) await q(c, 'INSERT INTO product_collections (product_id, collection_id, sort) VALUES ($1,$2,$3)', [id, cid, i]); }
  if (b.notes) { await q(c, 'DELETE FROM product_notes WHERE product_id = $1', [id]); for (const [i, n] of b.notes.entries()) await q(c, 'INSERT INTO product_notes (product_id, note_id, tier, sort) VALUES ($1,$2,$3,$4)', [id, n.noteId, n.tier, i]); }
}

async function productDetail(id) {
  const p = await one(null, 'SELECT * FROM products WHERE id = $1', [id]);
  if (!p) throw E.notFound('PRODUCT_NOT_FOUND');
  const [tr, variants, images, cats, cols, notes] = await Promise.all([
    many(null, 'SELECT * FROM product_translations WHERE product_id = $1', [id]),
    many(null, `SELECT v.*, i.on_hand, i.reserved, i.low_stock_threshold FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = $1 ORDER BY v.volume_ml`, [id]),
    many(null, 'SELECT pi.id, pi.sort, m.id AS media_id, m.url, m.is_placeholder, m.alt_en, m.alt_hy FROM product_images pi JOIN media m ON m.id = pi.media_id WHERE pi.product_id = $1 ORDER BY pi.sort, pi.id', [id]),
    many(null, 'SELECT category_id FROM product_categories WHERE product_id = $1', [id]),
    many(null, 'SELECT collection_id FROM product_collections WHERE product_id = $1 ORDER BY sort', [id]),
    many(null, 'SELECT note_id, tier FROM product_notes WHERE product_id = $1 ORDER BY tier, sort', [id]),
  ]);
  return { ...p, translations: Object.fromEntries(tr.map(({ product_id: _, locale, ...t }) => [locale, t])), variants, images,
    categoryIds: cats.map((r) => r.category_id), collectionIds: cols.map((r) => r.collection_id), notes: notes.map((n) => ({ noteId: n.note_id, tier: n.tier })) };
}

function register(api, { upload }) {
  api.get('/products', { summary: '93 Products list', auth: P, query: listQuery }, async (req, res) => {
    const params = [req.locale]; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(t.name ILIKE $${params.length} OR p.slug ILIKE $${params.length} OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.sku ILIKE $${params.length}))`); }
    if (req.query.status) { params.push(req.query.status); where.push(`p.status = $${params.length}`); }
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM products p LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $1 WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT p.id, p.slug, p.status, p.is_placeholder, COALESCE(t.name, te.name) AS name,
        (SELECT MIN(price_amd) FROM product_variants v WHERE v.product_id = p.id) AS price_from,
        (SELECT COALESCE(SUM(i.on_hand - i.reserved),0)::int FROM product_variants v JOIN inventory i ON i.variant_id = v.id WHERE v.product_id = p.id) AS available,
        (SELECT m.url FROM product_images pi JOIN media m ON m.id = pi.media_id WHERE pi.product_id = p.id ORDER BY pi.sort LIMIT 1) AS image_url
      FROM products p LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $1
      LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
      WHERE ${W} ORDER BY p.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.get('/products/:id', { summary: 'Product detail for the B0 edit modal', auth: P, params: idParam }, async (req, res) => res.json(await productDetail(req.params.id)));
  api.post('/products', { summary: 'Create product', auth: P, body: productBody }, async (req, res) => {
    const id = await withTransaction(async (c) => {
      const cols = PRODUCT_COLS.filter((k) => req.body[k] !== undefined);
      const row = await one(c, `INSERT INTO products (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, cols.map((k) => req.body[k]));
      if (!req.body.translations || !req.body.translations.en || !req.body.translations.en.name) throw E.validation([{ in: 'body', path: 'translations.en.name', code: 'required', message: 'English name required' }]);
      await saveRelations(c, row.id, req.body);
      await audit.log(c, { actorId: req.user.id, action: 'product.create', entity: 'products', entityId: row.id, diff: req.body, ip: req.ip });
      return row.id;
    });
    res.status(201).json(await productDetail(id));
  });
  api.patch('/products/:id', { summary: 'Update product (status draft/active/archived replaces deletion)', auth: P, params: idParam, body: productBody.partial() }, async (req, res) => {
    await withTransaction(async (c) => {
      const cols = PRODUCT_COLS.filter((k) => req.body[k] !== undefined);
      const r = cols.length
        ? await one(c, `UPDATE products SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(',')} WHERE id = $1 RETURNING id`, [req.params.id, ...cols.map((k) => req.body[k])])
        : await one(c, 'SELECT id FROM products WHERE id = $1', [req.params.id]);
      if (!r) throw E.notFound('PRODUCT_NOT_FOUND');
      await saveRelations(c, req.params.id, req.body);
      await audit.log(c, { actorId: req.user.id, action: 'product.update', entity: 'products', entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.json(await productDetail(req.params.id));
  });
  api.post('/products/:id/variants', { summary: 'Add a volume (variant) with its price and initial stock', auth: P, params: idParam, body: variantBody }, async (req, res) => {
    const v = await withTransaction(async (c) => {
      const { initial_stock: stock = 0, ...b } = req.body;
      const row = await one(c, 'INSERT INTO product_variants (product_id, volume_ml, sku, price_amd, compare_at_price_amd, is_active) VALUES ($1,$2,$3,$4,$5,COALESCE($6,true)) RETURNING *',
        [req.params.id, b.volume_ml, b.sku, b.price_amd, b.compare_at_price_amd ?? null, b.is_active ?? null]);
      await q(c, 'INSERT INTO inventory (variant_id, on_hand) VALUES ($1,$2)', [row.id, stock]);
      if (stock) await q(c, "INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, actor_user_id, comment) VALUES ($1,$2,0,'stock_count',$3,'initial stock')", [row.id, stock, req.user.id]);
      await audit.log(c, { actorId: req.user.id, action: 'variant.create', entity: 'product_variants', entityId: row.id, diff: req.body, ip: req.ip });
      return row;
    });
    res.status(201).json(v);
  });
  api.patch('/variants/:id', { summary: 'Update price / SKU / active flag of a variant', auth: P, params: idParam, body: variantBody.omit({ initial_stock: true }).partial() }, async (req, res) => {
    const cols = Object.keys(req.body);
    if (!cols.length) throw E.badRequest('NOTHING_TO_UPDATE');
    const row = await withTransaction(async (c) => {
      const r = await one(c, `UPDATE product_variants SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(',')} WHERE id = $1 RETURNING *`, [req.params.id, ...cols.map((k) => req.body[k])]);
      if (!r) throw E.notFound('VARIANT_NOT_FOUND');
      await audit.log(c, { actorId: req.user.id, action: 'variant.update', entity: 'product_variants', entityId: req.params.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.json(row);
  });
  api.post('/products/:id/images', { summary: 'Upload a product image (multipart field "file"); stored re-encoded', auth: P, params: idParam, middleware: upload.single('file') }, async (req, res) => {
    if (!req.file) throw E.badRequest('FILE_REQUIRED');
    const media = await require('./media.service').storeImage(req.file, req.user.id, { altEn: req.body.alt_en, altHy: req.body.alt_hy });
    const pi = await one(null, 'INSERT INTO product_images (product_id, media_id, sort) VALUES ($1,$2,(SELECT COALESCE(MAX(sort)+1,0) FROM product_images WHERE product_id = $1)) RETURNING id, sort', [req.params.id, media.id]);
    res.status(201).json({ ...pi, media });
  });
  api.patch('/products/:id/images/order', { summary: 'Reorder product images', auth: P, params: idParam, body: z.object({ imageIds: z.array(z.number().int().positive()).min(1) }) }, async (req, res) => {
    await withTransaction(async (c) => { for (const [i, imgId] of req.body.imageIds.entries()) await q(c, 'UPDATE product_images SET sort = $3 WHERE id = $2 AND product_id = $1', [req.params.id, imgId, i]); });
    res.json(await productDetail(req.params.id));
  });
  api.delete('/products/:id/images/:imageId', { summary: 'Remove an image from a product', auth: P, params: z.object({ id: z.coerce.number().int(), imageId: z.coerce.number().int() }) }, async (req, res) => {
    const r = await one(null, 'DELETE FROM product_images WHERE id = $2 AND product_id = $1 RETURNING id', [req.params.id, req.params.imageId]);
    if (!r) throw E.notFound('IMAGE_NOT_FOUND');
    res.json(await productDetail(req.params.id));
  });

  // 94 / 95 and taxonomy — shared translated CRUD
  crud.mount(api, { path: '/collections', table: 'collections', tr: 'collection_translations', fk: 'collection_id', permission: 'catalog.manage', summary: 'Collections (94)',
    fields: { slug, cover_media_id: z.number().int().positive().nullable().optional(), is_holiday: z.boolean().optional(), is_active: z.boolean().optional(), sort: z.number().int().optional(), is_placeholder: z.boolean().optional() },
    trFields: { name: z.string().max(200), description: z.string().max(4000).nullable() } });
  crud.mount(api, { path: '/categories', table: 'categories', tr: 'category_translations', fk: 'category_id', permission: 'catalog.manage', summary: 'Categories (95)',
    fields: { slug, parent_id: z.number().int().positive().nullable().optional(), is_active: z.boolean().optional(), sort: z.number().int().optional() },
    trFields: { name: z.string().max(200) } });
  crud.mount(api, { path: '/scent-families', table: 'scent_families', tr: 'scent_family_translations', fk: 'scent_family_id', permission: 'catalog.manage', summary: 'Scent families',
    fields: { key: slug, sort: z.number().int().optional() }, trFields: { name: z.string().max(200) } });
  crud.mount(api, { path: '/notes', table: 'notes', tr: 'note_translations', fk: 'note_id', permission: 'catalog.manage', summary: 'Perfume notes',
    fields: { key: slug }, trFields: { name: z.string().max(200) } });

  // 96 Inventory
  const I = { permission: 'inventory.manage' };
  api.get('/inventory', { summary: '96 Inventory / stock per variant', auth: I, query: listQuery.extend({ low: z.coerce.boolean().optional() }) }, async (req, res) => {
    const params = [req.locale]; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(v.sku ILIKE $${params.length} OR t.name ILIKE $${params.length})`); }
    if (req.query.low) where.push('i.on_hand - i.reserved <= i.low_stock_threshold');
    const W = where.join(' AND ');
    const base = `FROM product_variants v JOIN inventory i ON i.variant_id = v.id JOIN products p ON p.id = v.product_id
                  LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $1 LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'`;
    const total = await one(null, `SELECT COUNT(*)::int AS n ${base} WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT v.id AS variant_id, v.sku, v.volume_ml, COALESCE(t.name, te.name) AS name, i.on_hand, i.reserved,
        i.on_hand - i.reserved AS available, i.low_stock_threshold, p.is_placeholder ${base} WHERE ${W} ORDER BY available ASC, v.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.patch('/inventory/:id', { summary: 'Adjust stock (T11): set on-hand or apply a delta, with reason', auth: I, params: idParam,
    body: z.object({ onHand: z.number().int().min(0).optional(), delta: z.number().int().optional(), lowStockThreshold: z.number().int().min(0).optional(),
      reason: z.enum(['manual_adjust', 'stock_count']).default('manual_adjust'), comment: z.string().max(300).optional() }) }, async (req, res) => {
    const out = await withTransaction(async (c) => {
      let r = null;
      if (req.body.onHand != null || req.body.delta != null) r = await inventory.adjust(c, req.params.id, { ...req.body, actorId: req.user.id });
      if (req.body.lowStockThreshold != null) await q(c, 'UPDATE inventory SET low_stock_threshold = $2 WHERE variant_id = $1', [req.params.id, req.body.lowStockThreshold]);
      await audit.log(c, { actorId: req.user.id, action: 'inventory.adjust', entity: 'inventory', entityId: req.params.id, diff: req.body, ip: req.ip });
      return r || one(c, 'SELECT variant_id, on_hand, reserved FROM inventory WHERE variant_id = $1', [req.params.id]);
    });
    res.json(out);
  });
  api.get('/inventory/:id/movements', { summary: 'Stock movement ledger of a variant', auth: I, params: idParam },
    async (req, res) => res.json({ items: await many(null, 'SELECT * FROM inventory_movements WHERE variant_id = $1 ORDER BY id DESC LIMIT 200', [req.params.id]) }));
  api.get('/inventory/reservations', { summary: 'Held / committed / released reservations', auth: I, query: listQuery }, async (req, res) => {
    const params = []; let W = 'true';
    if (req.query.status) { params.push(req.query.status); W = `r.status = $1`; }
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM inventory_reservations r WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT r.*, o.order_number FROM inventory_reservations r JOIN orders o ON o.id = r.order_id WHERE ${W} ORDER BY r.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
}

module.exports = { register };
