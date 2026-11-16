'use strict';
const { one, many } = require('../../database/db');

/** The single enabled buy_x_get_y campaign active at `now` (DB enforces no overlap when D32 holds). */
const active = (client, now = new Date()) => one(client, `
  SELECT * FROM promotions WHERE type = 'buy_x_get_y' AND is_enabled AND starts_at <= $1 AND ends_at > $1
  ORDER BY id LIMIT 1`, [now]);

/**
 * Phase 2 §G.3: eligible = active product & variant, not excluded, and matched by
 * product-wide row, per-volume row, collection or category.
 */
const eligibleVariantIds = async (client, promotionId, variantIds) => {
  const rows = await many(client, `
    SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE v.id = ANY($2) AND v.is_active AND p.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM promotion_excluded_variants x WHERE x.promotion_id = $1 AND x.variant_id = v.id)
       AND ( EXISTS (SELECT 1 FROM promotion_eligible_products e WHERE e.promotion_id = $1 AND e.product_id = p.id AND (e.variant_id IS NULL OR e.variant_id = v.id))
          OR EXISTS (SELECT 1 FROM promotion_eligible_collections ec JOIN product_collections pc ON pc.collection_id = ec.collection_id WHERE ec.promotion_id = $1 AND pc.product_id = p.id)
          OR EXISTS (SELECT 1 FROM promotion_eligible_categories ec JOIN product_categories pc ON pc.category_id = ec.category_id WHERE ec.promotion_id = $1 AND pc.product_id = p.id) )`,
  [promotionId, variantIds]);
  return new Set(rows.map((r) => r.id));
};

const designatedGifts = (client, promotionId) => many(client, `
  SELECT g.variant_id, g.sort, v.product_id, v.price_amd FROM promotion_gift_variants g
    JOIN product_variants v ON v.id = g.variant_id JOIN products p ON p.id = v.product_id
   WHERE g.promotion_id = $1 AND v.is_active AND p.status = 'active'`, [promotionId]);

const translation = (client, promotionId, locale) => one(client, `
  SELECT COALESCE(t.title, te.title) AS title,
         COALESCE(t.banner_text_locked, te.banner_text_locked) AS banner_text_locked,
         COALESCE(t.banner_text_unlocked, te.banner_text_unlocked) AS banner_text_unlocked,
         COALESCE(t.terms_text, te.terms_text) AS terms_text
    FROM promotions p
    LEFT JOIN promotion_translations t ON t.promotion_id = p.id AND t.locale = $2
    LEFT JOIN promotion_translations te ON te.promotion_id = p.id AND te.locale = 'en'
   WHERE p.id = $1`, [promotionId, locale]);

module.exports = { active, eligibleVariantIds, designatedGifts, translation };
