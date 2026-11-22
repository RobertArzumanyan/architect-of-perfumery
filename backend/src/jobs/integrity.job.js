'use strict';
/** Nightly integrity checks (Phase 2 §O.4). Any non-empty result is an alert. */
const { many } = require('../database/db');

const CHECKS = {
  reserved_matches_held_reservations: `
    SELECT i.variant_id, i.reserved, COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'held'),0)::int AS held
      FROM inventory i LEFT JOIN inventory_reservations r ON r.variant_id = i.variant_id
     GROUP BY i.variant_id, i.reserved HAVING i.reserved <> COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'held'),0)`,
  gift_card_balance_matches_ledger: `
    SELECT g.id, g.balance_amd, g.initial_amd + COALESCE(SUM(t.delta_amd) FILTER (WHERE t.reason <> 'issue' AND t.reason <> 'capture'),0) AS ledger
      FROM gift_cards g LEFT JOIN gift_card_transactions t ON t.gift_card_id = g.id
     GROUP BY g.id HAVING g.balance_amd <> g.initial_amd + COALESCE(SUM(t.delta_amd) FILTER (WHERE t.reason <> 'issue' AND t.reason <> 'capture'),0)`,
  paid_online_orders_have_one_paid_payment: `
    SELECT o.id, o.order_number FROM orders o
     WHERE o.payment_status = 'paid' AND o.payment_method IN ('idram','card')
       AND (SELECT COUNT(*) FROM payments p WHERE p.order_id = o.id AND p.status = 'paid') <> 1`,
  paid_gift_card_purchases_are_issued: `
    SELECT oi.id AS order_item_id, o.order_number FROM order_items oi JOIN orders o ON o.id = oi.order_id
      LEFT JOIN gift_cards g ON g.purchase_order_item_id = oi.id
     WHERE oi.item_type = 'gift_card' AND o.payment_status = 'paid' AND g.id IS NULL`,
  booked_matches_bookings: `
    SELECT s.id, s.booked, COALESCE(SUM(b.participants) FILTER (WHERE b.status IN ('pending','held','confirmed')),0)::int AS active
      FROM booking_slots s LEFT JOIN bookings b ON b.slot_id = s.id
     GROUP BY s.id, s.booked HAVING s.booked <> COALESCE(SUM(b.participants) FILTER (WHERE b.status IN ('pending','held','confirmed')),0)`,
};

async function run() {
  const results = {};
  for (const [name, sql] of Object.entries(CHECKS)) {
    const rows = await many(null, sql);
    results[name] = { ok: rows.length === 0, violations: rows.slice(0, 50) };
  }
  return { ok: Object.values(results).every((r) => r.ok), checkedAt: new Date().toISOString(), results };
}

module.exports = { run };
