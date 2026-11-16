'use strict';
/** 92 Orders: list/search/filter, detail, status changes (T7), restock of returned goods. */
const { one, many, withTransaction } = require('../../database/db');
const ordersRepo = require('../orders/orders.repository');
const transitions = require('../orders/orders.transitions');
const inventory = require('../inventory/inventory.service');
const giftcards = require('../gift-cards/giftcards.service');
const promocodes = require('../promo-codes/promocodes.service');
const outbox = require('../../services/outbox');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const P = { permission: 'orders.manage' };

async function list(query) {
  const params = []; const where = ['true'];
  if (query.q) { params.push(`%${query.q}%`); where.push(`(o.order_number ILIKE $${params.length} OR o.email ILIKE $${params.length} OR u.first_name || ' ' || u.last_name ILIKE $${params.length})`); }
  if (query.status) { params.push(query.status); where.push(`o.status = $${params.length}`); }
  const total = await one(null, `SELECT COUNT(*)::int AS n FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE ${where.join(' AND ')}`, params);
  params.push(query.page_size, offset(query));
  const rows = await many(null, `SELECT o.id, o.order_number, o.email, o.status, o.payment_status, o.payment_method, o.total_amd, o.created_at,
                                        (o.promotion_id IS NOT NULL) AS has_free_gift, trim(coalesce(u.first_name,'') || ' ' || coalesce(u.last_name,'')) AS customer
                                   FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE ${where.join(' AND ')}
                                  ORDER BY o.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return page(rows, total.n, query);
}

async function detail(id) {
  const o = await ordersRepo.byId(null, id);
  if (!o) throw E.notFound('ORDER_NOT_FOUND');
  const [items, history, payments, reservations] = await Promise.all([
    ordersRepo.items(null, id), ordersRepo.statusHistory(null, id),
    many(null, 'SELECT id, provider, status, amount_amd, card_brand, card_last4, failure_code, paid_at, created_at FROM payments WHERE order_id = $1 ORDER BY id', [id]),
    many(null, 'SELECT variant_id, quantity, is_promo_gift, status, expires_at FROM inventory_reservations WHERE order_id = $1 ORDER BY variant_id', [id]),
  ]);
  const { pricing_snapshot: _s, ...order } = o;
  return { order, items, history, payments, reservations, allowedTransitions: await transitions.adminAllowed(o.status) };
}

/** T7 */
async function changeStatus(id, to, comment, actor, ip) {
  return withTransaction(async (c) => {
    const o = await ordersRepo.byId(c, id, true);
    if (!o) throw E.notFound('ORDER_NOT_FOUND');
    if (!(await transitions.adminAllowed(o.status)).includes(to)) throw E.conflict('TRANSITION_NOT_ALLOWED', { from: o.status, to });
    const effect = transitions.stockEffect(o.status, to, o.payment_method);
    const extra = {};
    if (to === 'refunded') extra.paymentStatus = 'refunded';
    if (to === 'shipped' || to === 'delivered') {
      if (o.payment_method === 'cod' && to === 'delivered') extra.paymentStatus = 'paid'; // collected by courier
    }
    const updated = await ordersRepo.transition(c, id, [o.status], to, extra);
    if (!updated) throw E.conflict('ORDER_CHANGED');
    if (effect === 'commit') { await inventory.commit(c, id, actor.id); await promocodes.markUsed(c, id); await giftcards.capture(c, id); }
    if (effect === 'release') { await inventory.release(c, id, actor.id); await giftcards.release(c, id); await promocodes.releaseFor(c, id); }
    await ordersRepo.history(c, id, o.status, to, 'admin', actor.id, comment || null);
    await audit.log(c, { actorId: actor.id, action: 'order.status', entity: 'orders', entityId: id, diff: { from: o.status, to, comment }, ip });
    await outbox.enqueue(c, { dedupeKey: `order_status:${id}:${to}`, to: o.email, template: 'order_status', locale: o.locale, payload: { orderNumber: o.order_number, status: to } });
    if (o.user_id) await c.query("INSERT INTO notifications (user_id, type, payload) VALUES ($1, 'order_status', $2)", [o.user_id, { orderNumber: o.order_number, status: to }]);
    return updated;
  });
}

/** Phase 2 §N: after commit, stock returns only when the admin confirms goods came back. */
async function restock(id, lines, actor, ip) {
  return withTransaction(async (c) => {
    const o = await ordersRepo.byId(c, id, true);
    if (!o) throw E.notFound('ORDER_NOT_FOUND');
    for (const l of lines) {
      const committed = await one(c, `SELECT COALESCE(SUM(quantity),0)::int AS q FROM inventory_reservations WHERE order_id = $1 AND variant_id = $2 AND status = 'committed'`, [id, l.variantId]);
      const returned = await one(c, `SELECT COALESCE(SUM(delta_on_hand),0)::int AS q FROM inventory_movements WHERE order_id = $1 AND variant_id = $2 AND reason = 'restock_return'`, [id, l.variantId]);
      if (l.quantity > committed.q - returned.q) throw E.conflict('RESTOCK_EXCEEDS_SOLD', { variantId: l.variantId });
      await inventory.restockReturn(c, id, l.variantId, l.quantity, actor.id);
    }
    await audit.log(c, { actorId: actor.id, action: 'order.restock', entity: 'orders', entityId: id, diff: { lines }, ip });
    return { ok: true };
  });
}

function register(api) {
  api.get('/orders', { summary: '92 Orders list', auth: P, query: listQuery }, async (req, res) => res.json(await list(req.query)));
  api.get('/orders/:id', { summary: 'Order detail incl. payments, reservations, allowed transitions', auth: P, params: idParam }, async (req, res) => res.json(await detail(req.params.id)));
  api.patch('/orders/:id/status', { summary: 'Change order status (allowed transitions per D08 rule)', auth: P, params: idParam,
    body: z.object({ status: z.enum(['received', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded']), comment: z.string().max(500).optional() }) },
  async (req, res) => res.json(await changeStatus(req.params.id, req.body.status, req.body.comment, req.user, req.ip)));
  api.post('/orders/:id/restock', { summary: 'Record goods physically returned (restock_return)', auth: P, params: idParam, status: 200,
    body: z.object({ lines: z.array(z.object({ variantId: z.number().int().positive(), quantity: z.number().int().positive() })).min(1) }) },
  async (req, res) => res.json(await restock(req.params.id, req.body.lines, req.user, req.ip)));
}

module.exports = { register, changeStatus };
