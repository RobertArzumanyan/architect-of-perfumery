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
      FROM booking_slots s LEFT JOIN bookings b ON b.slot_id = s.id AND b.status IN ('held','confirmed','completed')
     WHERE s.service_id = $1 AND to_char(s.starts_at AT TIME ZONE 'Asia/Yerevan','YYYY-MM') = $2 GROUP BY s.id ORDER BY s.starts_at`, [svc.id, req.query.month]) });
  });
  api.get('/bookings', { summary: 'A1 Booking management list', auth: B, query: listQuery }, async (req, res) => {
    const params = []; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(b.ref ILIKE $${params.length} OR b.email ILIKE $${params.length} OR b.first_name || ' ' || b.last_name ILIKE $${params.length})`); }
    if (req.query.status) { params.push(req.query.status); where.push(`b.status = $${params.length}`); }
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM bookings b WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    res.json(page(await many(null, `SELECT b.id, b.ref, b.status, b.participants, b.first_name, b.last_name, b.phone, b.email, b.notes, s.starts_at, s.ends_at
        FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE ${W} ORDER BY s.starts_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params), total.n, req.query));
  });
  api.patch('/bookings/:id', { summary: 'Mark completed / no-show / cancel a booking', auth: B, params: idParam,
    body: z.object({ status: z.enum(['completed', 'no_show', 'cancelled']) }) }, async (req, res) => {
    const b = await one(null, 'SELECT ref, status FROM bookings WHERE id = $1', [req.params.id]);
    if (!b) throw E.notFound('BOOKING_NOT_FOUND');
    if (req.body.status === 'cancelled') return res.json(await bookings.cancel(b.ref, req, null, req.user.id));
    const r = await withTransaction(async (c) => {
      const u = await one(c, "UPDATE bookings SET status = $2 WHERE id = $1 AND status = 'confirmed' RETURNING ref, status", [req.params.id, req.body.status]);
      if (!u) throw E.conflict('BOOKING_NOT_UPDATABLE');
      await audit.log(c, { actorId: req.user.id, action: 'booking.status', entity: 'bookings', entityId: req.params.id, diff: req.body, ip: req.ip });
      return u;
    });
    res.json(r);
  });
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
