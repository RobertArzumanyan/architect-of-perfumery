'use strict';
const { one, many, q } = require('../../database/db');

module.exports = {
  insertOrder: (c, o) => one(c, `
    INSERT INTO orders (checkout_idempotency_key, user_id, email, phone, locale, status, payment_status, payment_method,
      delivery_method_id, delivery_address, subtotal_amd, promo_gift_discount_amd, promo_code_discount_amd, gift_wrap_amd,
      delivery_amd, gift_card_applied_amd, total_amd, promo_code_id, promotion_id, promotion_version, pricing_snapshot,
      theme_at_purchase, reservation_expires_at, notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *`,
  [o.idempotencyKey, o.userId, o.email, o.phone, o.locale, o.status, o.paymentStatus, o.paymentMethod, o.deliveryMethodId,
    o.deliveryAddress, o.t.subtotal, o.t.promoGiftDiscount, o.t.promoCodeDiscount, o.t.giftWrap, o.t.delivery,
    o.t.giftCardApplied, o.t.total, o.promoCodeId, o.promotionId, o.promotionVersion, o.snapshot, o.theme,
    o.reservationExpiresAt, o.notes || null]),
  insertItem: (c, i) => one(c, `
    INSERT INTO order_items (order_id, item_type, variant_id, name_snapshot, volume_ml, quantity, unit_price_amd, discount_amd,
      line_total_amd, is_promo_gift, promotion_id, promo_group_index, gift_wrap_option_id, gift_wrap_amd)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
  [i.orderId, i.itemType, i.variantId || null, i.name, i.volumeMl || null, i.quantity, i.unitPrice, i.discount || 0,
    i.lineTotal, !!i.isPromoGift, i.promotionId || null, i.groupIndex || null, i.giftWrapOptionId || null, i.giftWrapAmd || 0]),
  insertGiftCardLine: (c, itemId, g) => q(c, `
    INSERT INTO order_gift_card_lines (order_item_id, design_id, amount_amd, recipient_name, recipient_email, message, send_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [itemId, g.designId, g.amount, g.recipientName, g.recipientEmail, g.message || null, g.sendAt || null]),
  history: (c, orderId, from, to, source, actorId = null, comment = null) => q(c,
    'INSERT INTO order_status_history (order_id, from_status, to_status, source, actor_user_id, comment) VALUES ($1,$2,$3,$4,$5,$6)',
    [orderId, from, to, source, actorId, comment]),
  byId: (c, id, lock = false) => one(c, `SELECT * FROM orders WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id]),
  byNumber: (c, num) => one(c, 'SELECT * FROM orders WHERE order_number = $1', [num]),
  byIdempotencyKey: (c, key) => one(c, 'SELECT * FROM orders WHERE checkout_idempotency_key = $1', [key]),
  items: (c, orderId) => many(c, `
    SELECT oi.*, g.design_id, g.amount_amd AS gift_card_amount, g.recipient_name, g.recipient_email, g.message AS gift_card_message, g.send_at,
           (SELECT m.url FROM product_variants v JOIN product_images pi ON pi.product_id = v.product_id JOIN media m ON m.id = pi.media_id
             WHERE v.id = oi.variant_id ORDER BY pi.sort, pi.id LIMIT 1) AS image_url
      FROM order_items oi LEFT JOIN order_gift_card_lines g ON g.order_item_id = oi.id
     WHERE oi.order_id = $1 ORDER BY oi.is_promo_gift, oi.id`, [orderId]),
  statusHistory: (c, orderId) => many(c, 'SELECT from_status, to_status, source, comment, created_at FROM order_status_history WHERE order_id = $1 ORDER BY id', [orderId]),
  /** Conditional transition — the WHERE clause is the concurrency guard (Phase 2 §M.1). */
  transition: (c, orderId, fromStatuses, to, extra = {}) => one(c, `
    UPDATE orders SET status = $3,
      payment_status = COALESCE($4, payment_status), cancel_reason = COALESCE($5, cancel_reason),
      reservation_expires_at = CASE WHEN $3 = 'pending_payment' THEN reservation_expires_at ELSE NULL END
     WHERE id = $1 AND status = ANY($2) RETURNING *`, [orderId, fromStatuses, to, extra.paymentStatus || null, extra.cancelReason || null]),
};
