'use strict';
/**
 * Booking calendar (Figma 15–18, 77, A0, A1). Capacity is enforced by a conditional UPDATE on the
 * slot row inside the booking transaction (T8), backed by CHECK (booked ≤ capacity) — race tests R2/R3.
 */
const crypto = require('crypto');
const { withTransaction, one, many, q } = require('../../database/db');
const generator = require('./slots.generator');
const outbox = require('../../services/outbox');
const { E } = require('../../utils/errors');

const serviceByKey = (key) => one(null, `SELECT * FROM booking_services WHERE key = $1 AND is_active`, [key]);

async function services(locale) {
  return many(null, `SELECT s.key, s.duration_min, s.max_participants, s.price_amd, COALESCE(t.name, te.name) AS name, COALESCE(t.description, te.description) AS description
                       FROM booking_services s
                       LEFT JOIN booking_service_translations t ON t.booking_service_id = s.id AND t.locale = $1
                       LEFT JOIN booking_service_translations te ON te.booking_service_id = s.id AND te.locale = 'en'
                      WHERE s.is_active ORDER BY s.id`, [locale]);
}

/** Month view: per day, free / busy / unavailable (Figma legend: Ազատ, Զբաղված, Անհասանելի). */
async function availability(serviceKey, month) {
  const svc = await serviceByKey(serviceKey);
  if (!svc) throw E.notFound('SERVICE_NOT_FOUND');
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // day 0 of next month = last day
  await generator.generate(null, svc.id, `${month}-01`, last);
  const days = await many(null, `
    SELECT to_char(starts_at AT TIME ZONE 'Asia/Yerevan', 'YYYY-MM-DD') AS day,
           COUNT(*) FILTER (WHERE NOT is_blocked AND starts_at > now() + make_interval(mins => $3) AND capacity - booked > 0)::int AS free_slots,
           COUNT(*)::int AS total_slots
      FROM booking_slots WHERE service_id = $1
       AND to_char(starts_at AT TIME ZONE 'Asia/Yerevan', 'YYYY-MM') = $2
     GROUP BY 1 ORDER BY 1`, [svc.id, month, svc.lead_time_min]);
  return { service: serviceKey, month, days: days.map((d) => ({ date: d.day, state: d.free_slots > 0 ? 'free' : 'busy', freeSlots: d.free_slots })) };
}

async function slots(serviceKey, date) {
  const svc = await serviceByKey(serviceKey);
  if (!svc) throw E.notFound('SERVICE_NOT_FOUND');
  await generator.generate(null, svc.id, date, date);
  const rows = await many(null, `
    SELECT id, starts_at, ends_at, capacity - booked AS remaining, is_blocked
      FROM booking_slots WHERE service_id = $1 AND (starts_at AT TIME ZONE 'Asia/Yerevan')::date = $2::date ORDER BY starts_at`, [svc.id, date]);
  const cutoff = Date.now() + svc.lead_time_min * 60_000;
  return { service: serviceKey, date, maxParticipants: svc.max_participants,
    slots: rows.map((s) => ({ id: s.id, startsAt: s.starts_at, endsAt: s.ends_at, remaining: Math.max(0, s.remaining),
      available: !s.is_blocked && s.remaining > 0 && new Date(s.starts_at).getTime() > cutoff })) };
}

const newRef = () => `B${crypto.randomInt(100000, 999999)}`;

/** T8. Idempotency-Key (header) is also stored on the booking (UNIQUE) as a second guard. */
async function create(req, b, idempotencyKey) {
  return withTransaction(async (c) => {
    const slot = await one(c, `SELECT s.*, sv.max_participants, sv.lead_time_min, sv.price_amd, sv.key AS service_key
                                 FROM booking_slots s JOIN booking_services sv ON sv.id = s.service_id WHERE s.id = $1`, [b.slotId]);
    if (!slot) throw E.notFound('SLOT_NOT_FOUND');
    if (b.participants > slot.max_participants) throw E.validation([{ in: 'body', path: 'participants', code: 'too_big', message: `max ${slot.max_participants}` }]);
    if (new Date(slot.starts_at).getTime() <= Date.now() + slot.lead_time_min * 60_000) throw E.conflict('SLOT_TOO_SOON');
    if (slot.price_amd) throw E.unavailable('PREPAID_BOOKING_NOT_ENABLED', { decision: 'D13' }); // prepaid flow awaits D13
    const ok = await one(c, `UPDATE booking_slots SET booked = booked + $2
                              WHERE id = $1 AND NOT is_blocked AND booked + $2 <= capacity RETURNING id`, [b.slotId, b.participants]);
    if (!ok) throw E.conflict('SLOT_FULL');
    let booking;
    for (let attempt = 0; attempt < 3 && !booking; attempt += 1) {
      await q(c, 'SAVEPOINT ref');
      try {
        booking = await one(c, `INSERT INTO bookings (ref, idempotency_key, slot_id, user_id, first_name, last_name, phone, email, participants, notes, status, locale)
                                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'confirmed',$11) RETURNING *`,
        [newRef(), idempotencyKey, b.slotId, req.user ? req.user.id : null, b.firstName, b.lastName, b.phone, b.email, b.participants, b.notes || null, req.locale]);
      } catch (e) {
        await q(c, 'ROLLBACK TO SAVEPOINT ref');
        if (e.code !== '23505' || e.constraint !== 'bookings_ref_key') throw e;
      }
    }
    await outbox.enqueue(c, { dedupeKey: `booking_confirmation:${booking.id}`, to: booking.email, template: 'booking_confirmation', locale: booking.locale,
      payload: { ref: booking.ref, startsAt: slot.starts_at, participants: booking.participants } });
    await outbox.enqueue(c, { dedupeKey: `booking_reminder:${booking.id}`, to: booking.email, template: 'booking_reminder', locale: booking.locale,
      payload: { ref: booking.ref, startsAt: slot.starts_at }, sendAfter: new Date(new Date(slot.starts_at).getTime() - 24 * 3600 * 1000) });
    return present(booking, slot);
  });
}

function present(b, slot) {
  return { ref: b.ref, status: b.status, participants: b.participants, startsAt: slot.starts_at, endsAt: slot.ends_at, service: slot.service_key };
}

async function byRef(ref, req, email) {
  const b = await one(null, `SELECT b.*, s.starts_at, s.ends_at, sv.key AS service_key FROM bookings b
                               JOIN booking_slots s ON s.id = b.slot_id JOIN booking_services sv ON sv.id = s.service_id WHERE b.ref = $1`, [ref]);
  const owner = b && ((req.user && b.user_id === req.user.id) || (email && email.toLowerCase() === b.email.toLowerCase()));
  if (!owner) throw E.notFound('BOOKING_NOT_FOUND');
  return { booking: b, view: present(b, b) };
}

/** T9: cancel → give the seats back on the same slot row. */
async function cancel(ref, req, email, actorId = null) {
  return withTransaction(async (c) => {
    const b = await one(c, `SELECT b.*, s.starts_at, sv.cancel_window_min FROM bookings b JOIN booking_slots s ON s.id = b.slot_id
                              JOIN booking_services sv ON sv.id = s.service_id WHERE b.ref = $1 FOR UPDATE OF b`, [ref]);
    const owner = b && (actorId || (req.user && b.user_id === req.user.id) || (email && email.toLowerCase() === b.email.toLowerCase()));
    if (!owner) throw E.notFound('BOOKING_NOT_FOUND');
    if (!actorId && b.cancel_window_min != null && new Date(b.starts_at).getTime() - Date.now() < b.cancel_window_min * 60_000) {
      throw E.conflict('CANCEL_WINDOW_PASSED');
    }
    const upd = await one(c, "UPDATE bookings SET status = 'cancelled' WHERE id = $1 AND status IN ('held','confirmed') RETURNING id", [b.id]);
    if (!upd) throw E.conflict('BOOKING_NOT_CANCELLABLE');
    await q(c, 'UPDATE booking_slots SET booked = booked - $2 WHERE id = $1', [b.slot_id, b.participants]);
    await q(c, "UPDATE email_outbox SET status = 'sent', sent_at = now() WHERE dedupe_key = $1 AND status = 'pending'", [`booking_reminder:${b.id}`]); // suppress reminder
    return { ref: b.ref, status: 'cancelled' };
  });
}

/** RFC 5545 calendar file for 18 "Add to calendar". */
function ics(view) {
  const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Architect of Perfumery//Booking//EN', 'BEGIN:VEVENT',
    `UID:${view.ref}@architect-of-perfumery`, `DTSTAMP:${fmt(Date.now())}`, `DTSTART:${fmt(view.startsAt)}`, `DTEND:${fmt(view.endsAt)}`,
    'SUMMARY:Architect of Perfumery — Laboratory visit', `DESCRIPTION:Booking ${view.ref}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

module.exports = { services, availability, slots, create, byRef, cancel, ics };
