'use strict';
const { one, many, q } = require('../../database/db');

module.exports = {
  byUser: (c, userId, lock = false) => one(c, `SELECT * FROM carts WHERE user_id = $1 ${lock ? 'FOR UPDATE' : ''}`, [userId]),
  byGuestHash: (c, hash, lock = false) => one(c, `SELECT * FROM carts WHERE guest_token = $1 AND user_id IS NULL AND expires_at > now() ${lock ? 'FOR UPDATE' : ''}`, [hash]),
  byId: (c, id, lock = false) => one(c, `SELECT * FROM carts WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id]),
  createForUser: (c, userId) => one(c,
    `INSERT INTO carts (user_id, expires_at) VALUES ($1, now() + interval '90 days')
     ON CONFLICT (user_id) WHERE user_id IS NOT NULL DO UPDATE SET updated_at = now() RETURNING *`, [userId]),
  createGuest: (c, hash) => one(c, "INSERT INTO carts (guest_token, expires_at) VALUES ($1, now() + interval '30 days') RETURNING *", [hash]),
  touch: (c, id) => q(c, 'UPDATE carts SET updated_at = now() WHERE id = $1', [id]),
  items: (c, cartId) => many(c, 'SELECT id, variant_id, quantity, gift_wrap_option_id FROM cart_items WHERE cart_id = $1 ORDER BY id', [cartId]),
  giftCardItems: (c, cartId) => many(c, 'SELECT * FROM cart_gift_card_items WHERE cart_id = $1 ORDER BY id', [cartId]),
  appliedGiftCardIds: async (c, cartId) => (await many(c, 'SELECT gift_card_id FROM cart_applied_gift_cards WHERE cart_id = $1 ORDER BY applied_at', [cartId])).map((r) => r.gift_card_id),
  /** Add or increase a line; the unique key (cart, variant, gift wrap) makes this race-free. */
  upsertItem: (c, cartId, variantId, qty, wrapId) => one(c, `
    INSERT INTO cart_items (cart_id, variant_id, quantity, gift_wrap_option_id) VALUES ($1,$2,$3,$4)
    ON CONFLICT ON CONSTRAINT cart_items_line_uq DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 99), updated_at = now()
    RETURNING *`, [cartId, variantId, qty, wrapId]),
  setItem: (c, cartId, itemId, qty, wrapId) => one(c,
    'UPDATE cart_items SET quantity = $3, gift_wrap_option_id = $4, updated_at = now() WHERE id = $2 AND cart_id = $1 RETURNING *', [cartId, itemId, qty, wrapId]),
  deleteItem: (c, cartId, itemId) => one(c, 'DELETE FROM cart_items WHERE id = $2 AND cart_id = $1 RETURNING id', [cartId, itemId]),
  addGiftCardItem: (c, cartId, i) => one(c, `
    INSERT INTO cart_gift_card_items (cart_id, design_id, amount_amd, recipient_name, recipient_email, message, send_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [cartId, i.designId, i.amount, i.recipientName, i.recipientEmail, i.message || null, i.sendAt || null]),
  updateGiftCardItem: (c, cartId, id, i) => one(c, `
    UPDATE cart_gift_card_items SET design_id=$3, amount_amd=$4, recipient_name=$5, recipient_email=$6, message=$7, send_at=$8
     WHERE id=$2 AND cart_id=$1 RETURNING *`, [cartId, id, i.designId, i.amount, i.recipientName, i.recipientEmail, i.message || null, i.sendAt || null]),
  deleteGiftCardItem: (c, cartId, id) => one(c, 'DELETE FROM cart_gift_card_items WHERE id=$2 AND cart_id=$1 RETURNING id', [cartId, id]),
  setPromoCode: (c, cartId, promoCodeId) => q(c, 'UPDATE carts SET promo_code_id = $2, updated_at = now() WHERE id = $1', [cartId, promoCodeId]),
  applyGiftCard: (c, cartId, giftCardId) => q(c, 'INSERT INTO cart_applied_gift_cards (cart_id, gift_card_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [cartId, giftCardId]),
  removeGiftCard: (c, cartId, giftCardId) => one(c, 'DELETE FROM cart_applied_gift_cards WHERE cart_id=$1 AND gift_card_id=$2 RETURNING gift_card_id', [cartId, giftCardId]),
  clear: async (c, cartId) => {
    await q(c, 'DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
    await q(c, 'DELETE FROM cart_gift_card_items WHERE cart_id = $1', [cartId]);
    await q(c, 'DELETE FROM cart_applied_gift_cards WHERE cart_id = $1', [cartId]);
    await q(c, 'UPDATE carts SET promo_code_id = NULL WHERE id = $1', [cartId]);
  },
  deleteCart: (c, cartId) => q(c, 'DELETE FROM carts WHERE id = $1', [cartId]),
};
