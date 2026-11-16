'use strict';
/**
 * Inventory hold → commit → release (Phase 2 §N). Every function takes the caller's transaction
 * client; callers own the transaction boundary (T3/T5/T6/T7/T11).
 *
 * Invariants (also enforced by the DB): reserved ≤ on_hand, reserved ≥ 0, on_hand ≥ 0.
 * Locks are always taken in ascending variant_id (Phase 2 §M.1) to rule out deadlocks.
 */
const { many, one, q } = require('../../database/db');
const { E } = require('../../utils/errors');

/** Lock inventory rows (ascending) and return Map<variantId, available>. */
async function lockAvailability(client, variantIds) {
  const ids = [...new Set(variantIds)].sort((a, b) => a - b);
  if (!ids.length) return new Map();
  const rows = await many(client,
    'SELECT variant_id, on_hand - reserved AS available FROM inventory WHERE variant_id = ANY($1) ORDER BY variant_id FOR UPDATE',
    [ids]);
  return new Map(rows.map((r) => [r.variant_id, r.available]));
}

/** Non-locking availability for display (cart, product cards). */
async function readAvailability(client, variantIds) {
  const ids = [...new Set(variantIds)];
  if (!ids.length) return new Map();
  const rows = await many(client, 'SELECT variant_id, on_hand - reserved AS available FROM inventory WHERE variant_id = ANY($1)', [ids]);
  return new Map(rows.map((r) => [r.variant_id, r.available]));
}

/**
 * Hold stock for an order. `lines`: [{ variantId, quantity, isPromoGift }]. Conditional UPDATE —
 * PostgreSQL re-checks the predicate after acquiring the row lock, so concurrent holds can never
 * oversell (verified by race test R1).
 */
async function hold(client, orderId, lines, expiresAt) {
  const sorted = [...lines].sort((a, b) => a.variantId - b.variantId || Number(a.isPromoGift) - Number(b.isPromoGift));
  for (const l of sorted) {
    const ok = await one(client,
      `UPDATE inventory SET reserved = reserved + $2, updated_at = now()
        WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING variant_id`, [l.variantId, l.quantity]);
    if (!ok) throw E.conflict('OUT_OF_STOCK', { variantId: l.variantId });
    await q(client,
      `INSERT INTO inventory_reservations (order_id, variant_id, quantity, is_promo_gift, status, expires_at)
       VALUES ($1,$2,$3,$4,'held',$5)
       ON CONFLICT (order_id, variant_id, is_promo_gift) DO UPDATE SET quantity = inventory_reservations.quantity + EXCLUDED.quantity`,
      [orderId, l.variantId, l.quantity, l.isPromoGift, expiresAt]);
    await q(client,
      `INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id)
       VALUES ($1, 0, $2, $3, $4)`, [l.variantId, l.quantity, l.isPromoGift ? 'reserve_gift' : 'reserve', orderId]);
  }
}

async function heldFor(client, orderId) {
  return many(client,
    `SELECT id, variant_id, quantity, is_promo_gift FROM inventory_reservations
      WHERE order_id = $1 AND status = 'held' ORDER BY variant_id, is_promo_gift FOR UPDATE`, [orderId]);
}

/** Commit all held reservations of an order: on_hand −= q, reserved −= q. */
async function commit(client, orderId, actorId = null) {
  for (const r of await heldFor(client, orderId)) {
    await q(client, 'UPDATE inventory SET on_hand = on_hand - $2, reserved = reserved - $2, updated_at = now() WHERE variant_id = $1', [r.variant_id, r.quantity]);
    await q(client, "UPDATE inventory_reservations SET status = 'committed', resolved_at = now() WHERE id = $1", [r.id]);
    await q(client,
      'INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id, actor_user_id) VALUES ($1,$2,$3,$4,$5,$6)',
      [r.variant_id, -r.quantity, -r.quantity, r.is_promo_gift ? 'commit_gift' : 'commit', orderId, actorId]);
  }
}

/** Release all held reservations of an order: reserved −= q. */
async function release(client, orderId, actorId = null) {
  for (const r of await heldFor(client, orderId)) {
    await q(client, 'UPDATE inventory SET reserved = reserved - $2, updated_at = now() WHERE variant_id = $1', [r.variant_id, r.quantity]);
    await q(client, "UPDATE inventory_reservations SET status = 'released', resolved_at = now() WHERE id = $1", [r.id]);
    await q(client,
      'INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id, actor_user_id) VALUES ($1,0,$2,$3,$4,$5)',
      [r.variant_id, -r.quantity, r.is_promo_gift ? 'release_gift' : 'release', orderId, actorId]);
  }
}

/**
 * Late payment after the hold was released (Phase 2 §N "Late paid after release"):
 * try to re-hold the same quantities atomically, then commit. Returns false if impossible.
 */
async function reHoldReleased(client, orderId) {
  const lines = await many(client,
    "SELECT variant_id, quantity, is_promo_gift FROM inventory_reservations WHERE order_id = $1 AND status = 'released' ORDER BY variant_id",
    [orderId]);
  await lockAvailability(client, lines.map((l) => l.variant_id));
  for (const l of lines) {
    const ok = await one(client,
      'UPDATE inventory SET reserved = reserved + $2 WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING variant_id', [l.variant_id, l.quantity]);
    if (!ok) return false; // caller rolls back to a savepoint
    await q(client, "UPDATE inventory_reservations SET status = 'held', resolved_at = NULL WHERE order_id = $1 AND variant_id = $2 AND is_promo_gift = $3",
      [orderId, l.variant_id, l.is_promo_gift]);
    await q(client, 'INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id, comment) VALUES ($1,0,$2,$3,$4,$5)',
      [l.variant_id, l.quantity, l.is_promo_gift ? 'reserve_gift' : 'reserve', orderId, 'late payment re-hold']);
  }
  return true;
}

/** Admin stock adjustment (T11). CHECK reserved ≤ on_hand rejects going below reserved stock. */
async function adjust(client, variantId, { onHand, delta, reason = 'manual_adjust', comment, actorId }) {
  const cur = await one(client, 'SELECT on_hand, reserved FROM inventory WHERE variant_id = $1 FOR UPDATE', [variantId]);
  if (!cur) throw E.notFound('VARIANT_NOT_FOUND');
  const next = onHand != null ? onHand : cur.on_hand + (delta || 0);
  if (next < cur.reserved) throw E.conflict('BELOW_RESERVED', { reserved: cur.reserved });
  await q(client, 'UPDATE inventory SET on_hand = $2, updated_at = now() WHERE variant_id = $1', [variantId, next]);
  await q(client, 'INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, actor_user_id, comment) VALUES ($1,$2,0,$3,$4,$5)',
    [variantId, next - cur.on_hand, reason, actorId, comment || null]);
  return { variantId, onHand: next, reserved: cur.reserved };
}

/** Restock goods physically returned after commit (Phase 2 §N; only on admin confirmation). */
async function restockReturn(client, orderId, variantId, quantity, actorId) {
  await q(client, 'UPDATE inventory SET on_hand = on_hand + $2 WHERE variant_id = $1', [variantId, quantity]);
  await q(client, "INSERT INTO inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id, actor_user_id) VALUES ($1,$2,0,'restock_return',$3,$4)",
    [variantId, quantity, orderId, actorId]);
}

module.exports = { lockAvailability, readAvailability, hold, commit, release, reHoldReleased, adjust, restockReturn };
