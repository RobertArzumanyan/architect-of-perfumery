'use strict';
/**
 * Promo-code usage accounting (Phase 2 §M.3 R7). Usage is counted at order creation
 * (conditional increment, CHECK times_used ≤ usage_limit) and given back on cancellation/expiry.
 */
const { one, q } = require('../../database/db');
const { E } = require('../../utils/errors');

async function consume(c, promoCodeId, orderId, userId, email) {
  const ok = await one(c, `UPDATE promo_codes SET times_used = times_used + 1
     WHERE id = $1 AND is_active AND (usage_limit IS NULL OR times_used < usage_limit) RETURNING id`, [promoCodeId]);
  if (!ok) throw E.conflict('PROMO_CODE_EXHAUSTED');
  await q(c, "INSERT INTO promo_code_redemptions (promo_code_id, order_id, user_id, email, status) VALUES ($1,$2,$3,$4,'held')",
    [promoCodeId, orderId, userId, email]);
}

const markUsed = (c, orderId) => q(c, "UPDATE promo_code_redemptions SET status = 'used' WHERE order_id = $1 AND status = 'held'", [orderId]);

async function releaseFor(c, orderId) {
  const r = await one(c, "UPDATE promo_code_redemptions SET status = 'released' WHERE order_id = $1 AND status = 'held' RETURNING promo_code_id", [orderId]);
  if (r) await q(c, 'UPDATE promo_codes SET times_used = times_used - 1 WHERE id = $1 AND times_used > 0', [r.promo_code_id]);
}

module.exports = { consume, markUsed, releaseFor };
