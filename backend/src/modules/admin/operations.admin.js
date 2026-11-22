'use strict';
/** A0 Bookings calendar, A1 Booking management (incl. availability rules, closures, slots) and lab requests. */
const { one, many, q, withTransaction } = require('../../database/db');
const generator = require('../bookings/slots.generator');
const bookings = require('../bookings/bookings.service');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const B = { permission: 'bookings.manage' };

function register(api) {
  api.get('/bookings/calendar', { summary: 'A0 Month calendar: slots with booked/capacity', auth: B,
    query: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), service: z.string().default('lab_visit') }) }, async (req, res) => {
    const svc = await one(null, 'SELECT id FROM booking_services WHERE key = $1', [req.query.service]);
    if (!svc) throw E.notFound('SERVICE_NOT_FOUND');
    const [y, m] = req.query.month.split('-').map(Number);
    await generator.generate(null, svc.id, `${req.query.month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
    res.json({ slots: await many(null, `SELECT s.id, s.starts_at, s.ends_at, s.capacity, s.booked, s.is_blocked,
        COALESCE(json_agg(json_build_object('ref', b.ref, 'name', b.first_name || ' ' || b.last_name, 'participants', b.participants, 'status', b.status)) FILTER (WHERE b.id IS NOT NULL), '[]') AS bookings
      FROM booking_slots s LEFT JOIN bookings b ON b.slot_id = s.id AND b.status IN ('pending','held','confirmed','completed')
     WHERE s.service_id = $1 AND to_char(s.starts_at AT TIME ZONE 'Asia/Yerevan','YYYY-MM') = $2 GROUP BY s.id ORDER BY s.starts_at`, [svc.id, req.query.month]) });
  });
  const bookingList = listQuery.extend({
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    only_new: z.enum(['1', 'true']).optional(),
    sort: z.enum(['created', 'visit', 'visit_asc']).default('created'),
  });
  const SORT = { created: 'b.created_at DESC', visit: 's.starts_at DESC', visit_asc: 's.starts_at ASC' };
  /** Counters for the sidebar badge, the page header and the "new booking" toast (polled by the admin layout). */
  api.get('/bookings/summary', { summary: 'A1 Pending / new booking counters + newest booking', auth: B }, async (_req, res) => {
    const r = await one(null, `SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
                                      COUNT(*) FILTER (WHERE admin_seen_at IS NULL)::int AS new,
                                      COUNT(*) FILTER (WHERE status IN ('pending','confirmed') AND (SELECT starts_at FROM booking_slots WHERE id = slot_id) >= date_trunc('day', now() AT TIME ZONE 'Asia/Yerevan') AT TIME ZONE 'Asia/Yerevan'
                                                       AND (SELECT starts_at FROM booking_slots WHERE id = slot_id) < (date_trunc('day', now() AT TIME ZONE 'Asia/Yerevan') + interval '1 day') AT TIME ZONE 'Asia/Yerevan')::int AS today,
                                      MAX(id)::int AS latest_id
                                 FROM bookings`);
    const latest = r.latest_id ? await one(null, `SELECT b.id, b.ref, b.first_name, b.last_name, b.created_at, s.starts_at FROM bookings b
                                                   JOIN booking_slots s ON s.id = b.slot_id WHERE b.id = $1`, [r.latest_id]) : null;
    res.json({ pending: r.pending, new: r.new, today: r.today, latest });
  });
  api.get('/bookings', { summary: 'A1 Booking management list (search, status, visit-date range, new only)', auth: B, query: bookingList }, async (req, res) => {
    const params = []; const where = ['true'];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (req.query.q) { const x = p(`%${req.query.q}%`); where.push(`(b.ref ILIKE ${x} OR b.email ILIKE ${x} OR b.phone ILIKE ${x} OR b.first_name || ' ' || b.last_name ILIKE ${x})`); }
    if (req.query.status) where.push(`b.status = ${p(req.query.status)}`);
    if (req.query.date_from) where.push(`s.starts_at >= (${p(req.query.date_from)}::date)::timestamp AT TIME ZONE 'Asia/Yerevan'`);
    if (req.query.date_to) where.push(`s.starts_at < ((${p(req.query.date_to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Yerevan')`);
    if (req.query.only_new) where.push('b.admin_seen_at IS NULL');
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE ${W}`, params);
    const lim = p(req.query.page_size); const off = p(offset(req.query));
    const rows = await many(null, `SELECT b.id, b.ref, b.status, b.participants, b.first_name, b.last_name, b.phone, b.email, b.notes,
        b.created_at, b.status_changed_at, (b.admin_seen_at IS NULL) AS is_new, s.starts_at, s.ends_at
        FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE ${W} ORDER BY ${SORT[req.query.sort]}, b.id DESC LIMIT ${lim} OFFSET ${off}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.post('/bookings/seen', { summary: 'Mark every booking as seen (clears the "new" badges)', auth: B, status: 200 }, async (_req, res) => {
    const r = await q(null, 'UPDATE bookings SET admin_seen_at = now() WHERE admin_seen_at IS NULL');
    await q(null, "UPDATE admin_notifications SET read_at = COALESCE(read_at, now()) WHERE type = 'booking_created' AND read_at IS NULL");
    res.json({ updated: r.rowCount });
  });
  api.get('/bookings/:id', { summary: 'A1 Booking detail (opening it marks it as seen) with status history', auth: B, params: idParam }, async (req, res) => {
    const d = await bookings.adminDetail(req.params.id, { markSeen: true });
    await q(null, "UPDATE admin_notifications SET read_at = COALESCE(read_at, now()) WHERE type = 'booking_created' AND (payload->>'bookingId')::bigint = $1 AND read_at IS NULL", [req.params.id]);
    res.json(d);
  });
  api.patch('/bookings/:id', { summary: 'Confirm / cancel a booking, mark it completed or no-show (validated transitions, audited)', auth: B, params: idParam,
    body: z.object({ status: z.enum(['confirmed', 'completed', 'no_show', 'cancelled']) }) },
  async (req, res) => res.json(await bookings.setStatus(req.params.id, req.body.status, req)));
  api.patch('/booking/slots/:id', { summary: 'Block / unblock a slot or change its capacity (never below booked)', auth: B, params: idParam,
    body: z.object({ isBlocked: z.boolean().optional(), capacity: z.number().int().min(0).max(100).optional() }) }, async (req, res) => {
    const s = await withTransaction(async (c) => {
      const r = await one(c, `UPDATE booking_slots SET is_blocked = COALESCE($2, is_blocked), capacity = COALESCE($3, capacity) WHERE id = $1 RETURNING *`,
        [req.params.id, req.body.isBlocked ?? null, req.body.capacity ?? null]);
      if (!r) throw E.notFound('SLOT_NOT_FOUND');
      await audit.log(c, { actorId: req.user.id, action: 'slot.update', entity: 'booking_slots', entityId: r.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.json(s);
  });
  api.post('/booking/slots/generate', { summary: 'Generate slots from rules for a date range (idempotent)', auth: B, status: 200,
    body: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) },
  async (req, res) => res.json({ created: await generator.generateAll(null, req.body.from, req.body.to) }));
  api.get('/booking/rules', { summary: 'Weekly availability rules (D13)', auth: B }, async (_req, res) => res.json({
    services: await many(null, 'SELECT * FROM booking_services ORDER BY id'),
    rules: await many(null, 'SELECT * FROM booking_availability_rules ORDER BY service_id, weekday, start_time'),
    blackouts: await many(null, "SELECT id, service_id, lower(period) AS starts_at, upper(period) AS ends_at, reason FROM booking_blackouts WHERE upper(period) > now() ORDER BY lower(period)"),
  }));
  api.put('/booking/rules', { summary: 'Replace weekly availability rules of a service (future empty slots are regenerated)', auth: B, status: 200,
    body: z.object({ serviceId: z.number().int().positive(), rules: z.array(z.object({ weekday: z.number().int().min(1).max(7), startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/), slotMinutes: z.number().int().min(5).max(600), capacity: z.number().int().min(1).nullable().optional() })) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      await q(c, 'DELETE FROM booking_availability_rules WHERE service_id = $1', [req.body.serviceId]);
      for (const r of req.body.rules) await q(c, 'INSERT INTO booking_availability_rules (service_id, weekday, start_time, end_time, slot_minutes, capacity) VALUES ($1,$2,$3,$4,$5,$6)',
        [req.body.serviceId, r.weekday, r.startTime, r.endTime, r.slotMinutes, r.capacity ?? null]);
      // Future slots without bookings are rebuilt; slots that already have bookings are kept untouched.
      await q(c, 'DELETE FROM booking_slots s WHERE s.service_id = $1 AND s.starts_at > now() AND s.booked = 0 AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id)', [req.body.serviceId]);
      await audit.log(c, { actorId: req.user.id, action: 'booking.rules', entity: 'booking_availability_rules', entityId: req.body.serviceId, diff: req.body, ip: req.ip });
    });
    res.json({ ok: true });
  });
  api.post('/booking/blackouts', { summary: 'Add a closure period', auth: B,
    body: z.object({ serviceId: z.number().int().positive().nullable().optional(), startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }), reason: z.string().max(200).optional() }) }, async (req, res) => {
    const r = await one(null, 'INSERT INTO booking_blackouts (service_id, period, reason) VALUES ($1, tstzrange($2,$3), $4) RETURNING id', [req.body.serviceId ?? null, req.body.startsAt, req.body.endsAt, req.body.reason || null]);
    await q(null, `UPDATE booking_slots SET is_blocked = true WHERE ($1::bigint IS NULL OR service_id = $1) AND tstzrange(starts_at, ends_at) && tstzrange($2,$3)`, [req.body.serviceId ?? null, req.body.startsAt, req.body.endsAt]);
    res.status(201).json(r);
  });
  api.get('/lab-requests', { summary: 'Laboratory requests (14)', auth: B, query: listQuery }, async (req, res) => {
    const params = []; let W = 'true';
    if (req.query.status) { params.push(req.query.status); W = 'status = $1'; }
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM lab_requests WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    res.json(page(await many(null, `SELECT * FROM lab_requests WHERE ${W} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params), total.n, req.query));
  });
  api.patch('/lab-requests/:id', { summary: 'Update a lab request status / link a booking', auth: B, params: idParam,
    body: z.object({ status: z.enum(['new', 'contacted', 'scheduled', 'closed']), bookingRef: z.string().optional() }) }, async (req, res) => {
    const booking = req.body.bookingRef ? await one(null, 'SELECT id FROM bookings WHERE ref = $1', [req.body.bookingRef]) : null;
    const r = await one(null, 'UPDATE lab_requests SET status = $2, booking_id = COALESCE($3, booking_id) WHERE id = $1 RETURNING *', [req.params.id, req.body.status, booking ? booking.id : null]);
    if (!r) throw E.notFound('LAB_REQUEST_NOT_FOUND');
    res.json(r);
  });
}

module.exports = { register };
