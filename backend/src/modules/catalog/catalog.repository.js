'use strict';
/**
 * Read models for the storefront. All text resolves in the request locale with English fallback.
 * Filtering is done in SQL with bound parameters only.
 */
const { many, one } = require('../../database/db');

const NAME = (alias, locale) => `COALESCE(${alias}.name, ${alias}e.name)`;

function buildFilters(f, params, { includePlaceholders }) {
  const where = ["p.status = 'active'"];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  if (!includePlaceholders) where.push('NOT p.is_placeholder');
  if (f.q) {
    const ph = add(`%${f.q}%`);
    where.push(`EXISTS (SELECT 1 FROM product_translations s WHERE s.product_id = p.id AND (s.name ILIKE ${ph} OR s.subtitle ILIKE ${ph}))`);
  }
  if (f.collection.length) where.push(`EXISTS (SELECT 1 FROM product_collections pc JOIN collections c ON c.id = pc.collection_id WHERE pc.product_id = p.id AND c.slug = ANY(${add(f.collection)}))`);
  if (f.category.length) where.push(`EXISTS (SELECT 1 FROM product_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id AND c.slug = ANY(${add(f.category)}))`);
  if (f.gender.length) where.push(`p.gender = ANY(${add(f.gender)})`);
  if (f.family.length) where.push(`EXISTS (SELECT 1 FROM scent_families sf WHERE sf.id = p.scent_family_id AND sf.key = ANY(${add(f.family)}))`);
  if (f.intensity.length) where.push(`p.intensity = ANY(${add(f.intensity)})`);
  if (f.notes.length) where.push(`EXISTS (SELECT 1 FROM product_notes pn JOIN notes n ON n.id = pn.note_id WHERE pn.product_id = p.id AND n.key = ANY(${add(f.notes)}))`);
  if (f.tag === 'new') where.push('p.is_new');
  if (f.tag === 'bestseller') where.push('p.is_bestseller');
  if (f.tag === 'gift') where.push('p.is_gift_suggestion');
  if (f.price_min != null) where.push(`pv.min_price >= ${add(f.price_min)}`);
  if (f.price_max != null) where.push(`pv.min_price <= ${add(f.price_max)}`);
  return where.join(' AND ');
}

const ORDER = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'pv.min_price ASC, p.id',
  price_desc: 'pv.min_price DESC, p.id',
  bestseller: 'p.is_bestseller DESC, sold.units DESC NULLS LAST, p.id',
  name: 'name ASC, p.id',
};

const BASE = (locale) => `
  FROM products p
  JOIN LATERAL (SELECT MIN(v.price_amd) AS min_price, MAX(v.price_amd) AS max_price
                  FROM product_variants v WHERE v.product_id = p.id AND v.is_active) pv ON pv.min_price IS NOT NULL
  LEFT JOIN product_translations t  ON t.product_id = p.id AND t.locale = '${locale}'
  LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
  LEFT JOIN LATERAL (SELECT SUM(oi.quantity) AS units FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id
                      WHERE v.product_id = p.id AND NOT oi.is_promo_gift) sold ON true`;

async function listProducts(filters, locale, opts) {
  const params = [];
  const where = buildFilters(filters, params, opts);
  const loc = ['hy', 'ru'].includes(locale) ? locale : 'en';
  const total = await one(null, `SELECT COUNT(*)::int AS n ${BASE(loc)} WHERE ${where}`, params);
  params.push(filters.page_size, (filters.page - 1) * filters.page_size);
  const rows = await many(null, `
    SELECT p.id, p.slug, ${NAME('t', loc)} AS name, COALESCE(t.subtitle, te.subtitle) AS subtitle, COALESCE(t.card_text, te.card_text) AS card_text,
           pv.min_price, pv.max_price, p.is_new, p.is_bestseller, p.is_gift_suggestion, p.is_placeholder
      ${BASE(loc)} WHERE ${where}
     ORDER BY ${ORDER[filters.sort]} LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total: total.n, rows };
}

async function facets(locale, opts) {
  const loc = ['hy', 'ru'].includes(locale) ? locale : 'en';
  const ph = opts.includePlaceholders ? 'true' : 'NOT p.is_placeholder';
  const [collections, categories, families, notes, price] = await Promise.all([
    many(null, `SELECT c.slug, COALESCE(t.name, te.name) AS name, COUNT(DISTINCT p.id)::int AS count
                  FROM collections c
                  LEFT JOIN collection_translations t ON t.collection_id = c.id AND t.locale = $1
                  LEFT JOIN collection_translations te ON te.collection_id = c.id AND te.locale = 'en'
                  LEFT JOIN product_collections pc ON pc.collection_id = c.id
                  LEFT JOIN products p ON p.id = pc.product_id AND p.status = 'active' AND ${ph}
                 WHERE c.is_active AND (${opts.includePlaceholders ? 'true' : 'NOT c.is_placeholder'})
                 GROUP BY c.id, t.name, te.name ORDER BY c.sort, c.id`, [loc]),
    many(null, `SELECT c.slug, COALESCE(t.name, te.name) AS name FROM categories c
                  LEFT JOIN category_translations t ON t.category_id = c.id AND t.locale = $1
                  LEFT JOIN category_translations te ON te.category_id = c.id AND te.locale = 'en'
                 WHERE c.is_active ORDER BY c.sort, c.id`, [loc]),
    many(null, `SELECT f.key, COALESCE(t.name, te.name) AS name FROM scent_families f
                  LEFT JOIN scent_family_translations t ON t.scent_family_id = f.id AND t.locale = $1
                  LEFT JOIN scent_family_translations te ON te.scent_family_id = f.id AND te.locale = 'en'
                 ORDER BY f.sort, f.id`, [loc]),
    many(null, `SELECT n.key, COALESCE(t.name, te.name) AS name FROM notes n
                  LEFT JOIN note_translations t ON t.note_id = n.id AND t.locale = $1
                  LEFT JOIN note_translations te ON te.note_id = n.id AND te.locale = 'en'
                 WHERE EXISTS (SELECT 1 FROM product_notes pn WHERE pn.note_id = n.id)
                 ORDER BY 2`, [loc]),
    one(null, `SELECT COALESCE(MIN(v.price_amd),0) AS min, COALESCE(MAX(v.price_amd),0) AS max
                 FROM product_variants v JOIN products p ON p.id = v.product_id
                WHERE v.is_active AND p.status = 'active' AND ${ph}`),
  ]);
  return {
    collections, categories, families, notes, price,
    genders: ['women', 'men', 'unisex'], intensities: ['light', 'medium', 'dense'],
  };
}

const variantsFor = (productIds) => many(null, `
  SELECT v.id, v.product_id, v.volume_ml, v.price_amd, v.compare_at_price_amd,
         GREATEST(COALESCE(i.on_hand,0) - COALESCE(i.reserved,0), 0) AS available
    FROM product_variants v LEFT JOIN inventory i ON i.variant_id = v.id
   WHERE v.product_id = ANY($1) AND v.is_active ORDER BY v.product_id, v.volume_ml`, [productIds]);

const imagesFor = (productIds, locale) => many(null, `
  SELECT pi.product_id, m.url, m.width, m.height, m.is_placeholder,
         CASE WHEN $2 = 'hy' THEN COALESCE(m.alt_hy, m.alt_en) ELSE m.alt_en END AS alt
    FROM product_images pi JOIN media m ON m.id = pi.media_id
   WHERE pi.product_id = ANY($1) ORDER BY pi.product_id, pi.sort, pi.id`, [productIds, locale]);

async function productBySlug(slug, locale, opts) {
  const loc = ['hy', 'ru'].includes(locale) ? locale : 'en';
  return one(null, `
    SELECT p.*, ${NAME('t', loc)} AS name, COALESCE(t.subtitle, te.subtitle) AS subtitle, COALESCE(t.card_text, te.card_text) AS card_text,
           COALESCE(t.short_description, te.short_description) AS short_description,
           COALESCE(t.character_text, te.character_text) AS character_text,
           COALESCE(t.usage_tips, te.usage_tips) AS usage_tips,
           sf.key AS family_key, COALESCE(sft.name, sfte.name) AS family_name
      FROM products p
      LEFT JOIN product_translations t  ON t.product_id = p.id AND t.locale = $2
      LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
      LEFT JOIN scent_families sf ON sf.id = p.scent_family_id
      LEFT JOIN scent_family_translations sft ON sft.scent_family_id = sf.id AND sft.locale = $2
      LEFT JOIN scent_family_translations sfte ON sfte.scent_family_id = sf.id AND sfte.locale = 'en'
     WHERE p.slug = $1 AND p.status = 'active' ${opts.includePlaceholders ? '' : 'AND NOT p.is_placeholder'}`, [slug, loc]);
}

const notesFor = (productId, locale) => many(null, `
  SELECT pn.tier, n.key, COALESCE(t.name, te.name) AS name
    FROM product_notes pn JOIN notes n ON n.id = pn.note_id
    LEFT JOIN note_translations t ON t.note_id = n.id AND t.locale = $2
    LEFT JOIN note_translations te ON te.note_id = n.id AND te.locale = 'en'
   WHERE pn.product_id = $1 ORDER BY pn.tier, pn.sort`, [productId, locale]);

const reviewsFor = (productId) => many(null, `
  SELECT id, rating, title, body, author_display, locale, is_placeholder, created_at
    FROM reviews WHERE product_id = $1 AND status = 'approved' ORDER BY created_at DESC LIMIT 20`, [productId]);

const similarIds = (productId, limit, opts) => many(null, `
  SELECT p2.id FROM products p1 JOIN products p2 ON p2.id <> p1.id AND p2.status = 'active'
   ${opts.includePlaceholders ? '' : 'AND NOT p2.is_placeholder'}
   WHERE p1.id = $1
   ORDER BY (p2.scent_family_id IS NOT DISTINCT FROM p1.scent_family_id) DESC,
            (p2.gender IS NOT DISTINCT FROM p1.gender) DESC,
            (SELECT COUNT(*) FROM product_notes a JOIN product_notes b ON a.note_id = b.note_id
              WHERE a.product_id = p1.id AND b.product_id = p2.id) DESC, p2.id
   LIMIT $2`, [productId, limit]);

const wishlistedSet = async (userId, productIds) => {
  if (!userId) return new Set();
  const rows = await many(null, 'SELECT product_id FROM wishlist_items WHERE user_id = $1 AND product_id = ANY($2)', [userId, productIds]);
  return new Set(rows.map((r) => r.product_id));
};

async function cardRowsByIds(ids, locale) {
  const loc = ['hy', 'ru'].includes(locale) ? locale : 'en';
  return many(null, `
    SELECT p.id, p.slug, ${NAME('t', loc)} AS name, COALESCE(t.subtitle, te.subtitle) AS subtitle, COALESCE(t.card_text, te.card_text) AS card_text,
           pv.min_price, pv.max_price, p.is_new, p.is_bestseller, p.is_gift_suggestion, p.is_placeholder
      ${BASE(loc)} WHERE p.id = ANY($1)`, [ids]);
}

module.exports = { cardRowsByIds, listProducts, facets, variantsFor, imagesFor, productBySlug, notesFor, reviewsFor, similarIds, wishlistedSet };
