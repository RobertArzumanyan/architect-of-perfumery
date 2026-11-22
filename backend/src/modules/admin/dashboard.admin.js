'use strict';
/** 90 Dashboard and 91 Sales analytics. Revenue counts paid orders only; free gifts are reported separately. */
const { one, many } = require('../../database/db');
const { z } = require('./admin.common');

const PAID = "o.payment_status = 'paid' AND o.status NOT IN ('cancelled','refunded')";
const pct = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

async function kpis(days) {
  const k = await one(null, `
    SELECT
      COALESCE(SUM(total_amd) FILTER (WHERE created_at >= now() - make_interval(days => $1)), 0)::bigint AS sales,
      COALESCE(SUM(total_amd) FILTER (WHERE created_at <  now() - make_interval(days => $1) AND created_at >= now() - make_interval(days => $1 * 2)), 0)::bigint AS sales_prev,
      COUNT(*) FILTER (WHERE created_at >= now() - make_interval(days => $1))::int AS orders,
      COUNT(*) FILTER (WHERE created_at <  now() - make_interval(days => $1) AND created_at >= now() - make_interval(days => $1 * 2))::int AS orders_prev
    FROM orders o WHERE ${PAID}`, [days]);
  const b = await one(null, `SELECT COUNT(*) FILTER (WHERE created_at >= now() - make_interval(days => $1))::int AS cur,
                                    COUNT(*) FILTER (WHERE created_at < now() - make_interval(days => $1) AND created_at >= now() - make_interval(days => $1*2))::int AS prev
                               FROM bookings WHERE status IN ('pending','confirmed','completed')`, [days]);
  const c = await one(null, `SELECT COUNT(*) FILTER (WHERE created_at >= now() - make_interval(days => $1))::int AS cur,
                                    COUNT(*) FILTER (WHERE created_at < now() - make_interval(days => $1) AND created_at >= now() - make_interval(days => $1*2))::int AS prev
                               FROM users u WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)`, [days]);
  return {
    sales: { value: k.sales, change: pct(k.sales, k.sales_prev) },
    orders: { value: k.orders, change: pct(k.orders, k.orders_prev) },
    bookings: { value: b.cur, change: pct(b.cur, b.prev) },
    customers: { value: c.cur, change: pct(c.cur, c.prev) },
  };
}

const salesSeries = (from, to, group) => many(null, `
  SELECT to_char(date_trunc($3, o.created_at AT TIME ZONE 'Asia/Yerevan'), 'YYYY-MM-DD') AS bucket,
         SUM(o.total_amd)::bigint AS sales, COUNT(*)::int AS orders, COALESCE(SUM(o.promo_gift_discount_amd),0)::bigint AS gifts_value
    FROM orders o WHERE ${PAID} AND o.created_at >= $1 AND o.created_at < $2
   GROUP BY 1 ORDER BY 1`, [from, to, group]);

const byCollection = (from, to, locale) => many(null, `
  SELECT c.slug, COALESCE(t.name, te.name) AS name, SUM(oi.line_total_amd)::bigint AS sales, SUM(oi.quantity)::int AS units
    FROM orders o JOIN order_items oi ON oi.order_id = o.id AND oi.item_type = 'product' AND NOT oi.is_promo_gift
    JOIN product_variants v ON v.id = oi.variant_id JOIN product_collections pc ON pc.product_id = v.product_id
    JOIN collections c ON c.id = pc.collection_id
    LEFT JOIN collection_translations t ON t.collection_id = c.id AND t.locale = $3
    LEFT JOIN collection_translations te ON te.collection_id = c.id AND te.locale = 'en'
   WHERE ${PAID} AND o.created_at >= $1 AND o.created_at < $2
   GROUP BY c.id, t.name, te.name ORDER BY sales DESC`, [from, to, locale]);

const recentOrders = () => many(null, `
  SELECT o.order_number, COALESCE(NULLIF(trim(u.first_name || ' ' || left(u.last_name, 1) || '.'), '.'), o.email) AS customer,
         o.total_amd, o.status, o.created_at
    FROM orders o LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 8`);

const range = z.object({
  from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
  group: z.enum(['day', 'week', 'month']).default('day'),
});

function register(api) {
  api.get('/dashboard', { summary: '90 Dashboard: KPIs (vs previous period), sales chart, by collection, recent orders', auth: { permission: 'dashboard.view' },
    query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }, async (req, res) => {
    const to = new Date(); const from = new Date(Date.now() - req.query.days * 86400000);
    const [k, series, cols, recent] = await Promise.all([kpis(req.query.days), salesSeries(from, to, 'day'), byCollection(from, to, req.locale), recentOrders()]);
    res.json({ kpis: k, salesSeries: series, byCollection: cols, recentOrders: recent });
  });
  api.get('/analytics/sales', { summary: '91 Sales analytics time series', auth: { permission: 'analytics.view' }, query: range }, async (req, res) => {
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 90 * 86400000);
    const [series, cols, promo] = await Promise.all([
      salesSeries(from, to, req.query.group), byCollection(from, to, req.locale),
      one(null, `SELECT COUNT(DISTINCT o.id)::int AS orders, COALESCE(SUM(oi.quantity),0)::int AS gift_units, COALESCE(SUM(oi.discount_amd),0)::bigint AS gift_value
                   FROM orders o JOIN order_items oi ON oi.order_id = o.id AND oi.is_promo_gift WHERE ${PAID} AND o.created_at >= $1 AND o.created_at < $2`, [from, to]),
    ]);
    res.json({ from, to, group: req.query.group, series, byCollection: cols, buy5get1: promo });
  });
}

module.exports = { register };
