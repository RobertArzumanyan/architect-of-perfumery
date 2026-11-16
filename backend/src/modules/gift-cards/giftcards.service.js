'use strict';
/**
 * Gift-card money movements (Phase 2 §C.8, §M.2 T3/T5/T6/T12). The balance is debited when an
 * order is created ("hold"); on payment it is captured (ledger only), on failure/expiry released.
 * Invariant: balance = initial + Σ ledger deltas (nightly integrity check, race test R6).
 */
const { one, many, q } = require('../../database/db');
const outbox = require('../../services/outbox');
const { E } = require('../../utils/errors');
const { sha256, giftCardCode, normalizeGiftCode } = require('../../utils/crypto');

/** Lock applied gift cards in id order (lock order: promo_codes → gift_cards → inventory). */
const lockCards = (c, ids) => (ids.length
  ? many(c, 'SELECT id FROM gift_cards WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids])
  : Promise.resolve([]));

async function hold(c, orderId, applied) {
  for (const a of [...applied].sort((x, y) => x.id - y.id)) {
    const ok = await one(c, `UPDATE gift_cards SET balance_amd = balance_amd - $2
        WHERE id = $1 AND status = 'active' AND balance_amd >= $2 AND (expires_at IS NULL OR expires_at > now()) RETURNING id`, [a.id, a.amount]);
    if (!ok) throw E.conflict('GIFT_CARD_BALANCE', { last4: a.last4 });
    await q(c, "INSERT INTO gift_card_transactions (gift_card_id, order_id, delta_amd, reason) VALUES ($1,$2,$3,'hold')", [a.id, orderId, -a.amount]);
  }
}

/** Capture is bookkeeping only (the balance was already debited by the hold). */
async function capture(c, orderId) {
  const holds = await many(c, "SELECT gift_card_id, delta_amd FROM gift_card_transactions WHERE order_id = $1 AND reason = 'hold'", [orderId]);
  for (const h of holds) {
    const done = await one(c, "SELECT 1 FROM gift_card_transactions WHERE order_id = $1 AND gift_card_id = $2 AND reason IN ('capture','release')", [orderId, h.gift_card_id]);
    if (!done) await q(c, "INSERT INTO gift_card_transactions (gift_card_id, order_id, delta_amd, reason) VALUES ($1,$2,$3,'capture')", [h.gift_card_id, orderId, h.delta_amd]);
  }
}

/** Return held amounts to the cards (failure / expiry / cancellation before payment). Idempotent. */
async function release(c, orderId) {
  const holds = await many(c, "SELECT gift_card_id, delta_amd FROM gift_card_transactions WHERE order_id = $1 AND reason = 'hold' ORDER BY gift_card_id", [orderId]);
  for (const h of holds) {
    const done = await one(c, "SELECT 1 FROM gift_card_transactions WHERE order_id = $1 AND gift_card_id = $2 AND reason IN ('capture','release')", [orderId, h.gift_card_id]);
    if (done) continue;
    await q(c, 'UPDATE gift_cards SET balance_amd = balance_amd + $2 WHERE id = $1', [h.gift_card_id, -h.delta_amd]);
    await q(c, "INSERT INTO gift_card_transactions (gift_card_id, order_id, delta_amd, reason) VALUES ($1,$2,$3,'release')", [h.gift_card_id, orderId, -h.delta_amd]);
  }
}

/**
 * Issue purchased gift cards for a paid order (T12). The UNIQUE purchase_order_item_id makes this
 * exactly-once even if two callbacks race. The plain code exists only in the outbox email payload.
 */
async function issueForOrder(c, order) {
  const lines = await many(c, `SELECT g.* FROM order_gift_card_lines g JOIN order_items oi ON oi.id = g.order_item_id WHERE oi.order_id = $1`, [order.id]);
  const expiryMonths = await require('../../services/businessRules').get('giftcards.expiry_months', null); // D16
  for (const l of lines) {
    const code = giftCardCode();
    const card = await one(c, `
      INSERT INTO gift_cards (code_hash, code_last4, initial_amd, balance_amd, design_id, purchase_order_item_id, purchaser_user_id,
                              recipient_name, recipient_email, message, send_at, expires_at)
      VALUES ($1,$2,$3,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $11::int IS NULL THEN NULL ELSE now() + ($11 || ' months')::interval END)
      ON CONFLICT (purchase_order_item_id) DO NOTHING RETURNING id`,
    [sha256(normalizeGiftCode(code)), code.slice(-4), l.amount_amd, l.design_id, l.order_item_id, order.user_id,
      l.recipient_name, l.recipient_email, l.message, l.send_at, expiryMonths]);
    if (!card) continue; // already issued by a concurrent/duplicate callback
    await q(c, "INSERT INTO gift_card_transactions (gift_card_id, order_id, delta_amd, reason) VALUES ($1,$2,$3,'issue')", [card.id, order.id, l.amount_amd]);
    await outbox.enqueue(c, {
      dedupeKey: `gift_card_delivery:${card.id}`, to: l.recipient_email, template: 'gift_card_delivery', locale: order.locale,
      payload: { code, amount: l.amount_amd, recipientName: l.recipient_name, message: l.message, giftCardId: card.id },
      sendAfter: l.send_at ? `${l.send_at.toISOString ? l.send_at.toISOString().slice(0, 10) : l.send_at}T09:00:00+04:00` : null,
    });
  }
}

async function checkBalance(code) {
  const gc = await one(null, 'SELECT code_last4, balance_amd, status, expires_at FROM gift_cards WHERE code_hash = $1', [sha256(normalizeGiftCode(code))]);
  if (!gc) throw E.notFound('GIFT_CARD_INVALID');
  return { last4: gc.code_last4, balance: gc.balance_amd, status: gc.status, expiresAt: gc.expires_at };
}

module.exports = { lockCards, hold, capture, release, issueForOrder, checkBalance };
