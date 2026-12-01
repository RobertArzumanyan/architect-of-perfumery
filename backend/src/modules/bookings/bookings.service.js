'use strict';
/**
 * Booking calendar (Figma 15–18, 77, A0, A1). Capacity is enforced by a conditional UPDATE on the
 * slot row inside the booking transaction (T8), backed by CHECK (booked ≤ capacity) — race tests R2/R3.
 *
 * Workflow (migration 0005): a new booking is stored as 'pending' with its seats already held on the slot,
 * an admin notification is written in the same transaction, and the administrator then confirms or cancels
 * it. Confirmed visits are later marked completed (or no-show). Every transition is audited.
 */
const crypto = require('crypto');
const { withTransaction, one, many, q } = require('../../database/db');
const generator = require('./slots.generator');
const outbox = require('../../services/outbox');
const legal = require('../legal/legal.service');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');

/** The studio's local time zone. Every date shown to customers and admins is interpreted in it. */
const TZ = 'Asia/Yerevan';
/** Statuses that hold seats on the slot (booking_slots.booked = Σ participants of these). */
const ACTIVE = ['pending', 'held', 'confirmed'];

/** Allowed administrator transitions. 'pending' is never set by hand: it is the initial state. */
const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  held: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'no_show', 'cancelled'],
  completed: [],
  no_show: [],
  cancelled: [],
  expired: [],
};

const serviceByKey = (key) => one(null, `SELECT * FROM booking_services WHERE key = $1 AND is_active`, [key]);

async function services(locale) {
  // visit_price_amd arrives with migration 0009; until it has run the service list must still load
  const price = (await legal.legalTablesReady()) ? 's.visit_price_amd' : 'NULL::int AS visit_price_amd';
  return many(null, `SELECT s.key, s.duration_min, s.max_participants, s.price_amd, ${price}, s.cancel_window_min, COALESCE(t.name, te.name) AS name, COALESCE(t.description, te.description) AS description
                       FROM booking_services s
                       LEFT JOIN booking_service_translations t ON t.booking_service_id = s.id AND t.locale = $1
                       LEFT JOIN booking_service_translations te ON te.booking_service_id = s.id AND te.locale = 'en'
                      WHERE s.is_active ORDER BY s.id`, [locale]);
}

/**
 * Month view: per day 'free' (at least one bookable slot), 'busy' (bookable slots exist but all are full)
 * or 'unavailable' (closed day, blocked, or already in the past / inside the lead time).
 * Past days used to be reported as 'busy', which told customers the studio was fully booked.
 */
async function availability(serviceKey, month) {
  const svc = await serviceByKey(serviceKey);
  if (!svc) throw E.notFound('SERVICE_NOT_FOUND');
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // day 0 of next month = last day
  await generator.generate(null, svc.id, `${month}-01`, last);
  const days = await many(null, `
    SELECT to_char(starts_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS day,
           COUNT(*) FILTER (WHERE NOT is_blocked AND starts_at > now() + make_interval(mins => $3) AND capacity - booked > 0)::int AS free_slots,
           COUNT(*) FILTER (WHERE NOT is_blocked AND starts_at > now() + make_interval(mins => $3))::int AS open_slots
      FROM booking_slots WHERE service_id = $1
       AND to_char(starts_at AT TIME ZONE '${TZ}', 'YYYY-MM') = $2
     GROUP BY 1 ORDER BY 1`, [svc.id, month, svc.lead_time_min]);
  return {
    service: serviceKey, month, timezone: TZ,
    days: days.map((d) => ({ date: d.day, state: d.free_slots > 0 ? 'free' : d.open_slots > 0 ? 'busy' : 'unavailable', freeSlots: d.free_slots })),
  };
}

async function slots(serviceKey, date) {
  const svc = await serviceByKey(serviceKey);
  if (!svc) throw E.notFound('SERVICE_NOT_FOUND');
  await generator.generate(null, svc.id, date, date);
  const rows = await many(null, `
    SELECT id, starts_at, ends_at, capacity - booked AS remaining, is_blocked
      FROM booking_slots WHERE service_id = $1 AND (starts_at AT TIME ZONE '${TZ}')::date = $2::date ORDER BY starts_at`, [svc.id, date]);
  const cutoff = Date.now() + svc.lead_time_min * 60_000;
  return { service: serviceKey, date, timezone: TZ, maxParticipants: svc.max_participants, durationMin: svc.duration_min,
    slots: rows.map((s) => ({ id: s.id, startsAt: s.starts_at, endsAt: s.ends_at, remaining: Math.max(0, s.remaining),
      available: !s.is_blocked && s.remaining > 0 && new Date(s.starts_at).getTime() > cutoff })) };
}

const newRef = () => `B${crypto.randomInt(100000, 999999)}`;
const digits = (phone) => String(phone || '').replace(/\D/g, '');

/** T8. Idempotency-Key (header) is also stored on the booking (UNIQUE) as a second guard. */
async function create(req, b, idempotencyKey) {
  return withTransaction(async (c) => {
    const slot = await one(c, `SELECT s.*, sv.max_participants, sv.lead_time_min, sv.price_amd, sv.key AS service_key
                                 FROM booking_slots s JOIN booking_services sv ON sv.id = s.service_id WHERE s.id = $1`, [b.slotId]);
    if (!slot) throw E.notFound('SLOT_NOT_FOUND');
    if (b.participants > slot.max_participants) throw E.validation([{ in: 'body', path: 'participants', code: 'too_big', message: `max ${slot.max_participants}` }]);
    if (new Date(slot.starts_at).getTime() <= Date.now() + slot.lead_time_min * 60_000) throw E.conflict('SLOT_TOO_SOON');
    if (slot.price_amd) throw E.unavailable('PREPAID_BOOKING_NOT_ENABLED', { decision: 'D13' }); // prepaid flow awaits D13
    const accepted = await legal.verifyAcceptance(c, 'booking', b.legal); // Terms + cancellation/privacy policies (current versions)
    // Lock the slot row first: concurrent requests for the same slot are serialised from here on.
    await one(c, 'SELECT id FROM booking_slots WHERE id = $1 FOR UPDATE', [b.slotId]);
    // Same person, same slot, still active → a duplicate (double click in two tabs, resubmitted form…).
    // Checked before capacity so the person is told they already booked, even when their booking filled the slot.
    const dup = await one(c, `SELECT ref FROM bookings WHERE slot_id = $1 AND status = ANY($2)
                                AND (lower(email) = lower($3) OR regexp_replace(phone, '\\D', '', 'g') = $4) LIMIT 1`,
    [b.slotId, ACTIVE, b.email, digits(b.phone)]);
    if (dup) throw E.conflict('BOOKING_DUPLICATE', { ref: dup.ref });
    const ok = await one(c, `UPDATE booking_slots SET booked = booked + $2
                              WHERE id = $1 AND NOT is_blocked AND booked + $2 <= capacity RETURNING id`, [b.slotId, b.participants]);
    if (!ok) throw E.conflict('SLOT_FULL');
    let booking;
    for (let attempt = 0; attempt < 3 && !booking; attempt += 1) {
      await q(c, 'SAVEPOINT ref');
      try {
        booking = await one(c, `INSERT INTO bookings (ref, idempotency_key, slot_id, user_id, first_name, last_name, phone, email, participants, notes, status, locale, status_changed_at)
                                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',$11, now()) RETURNING *`,
        [newRef(), idempotencyKey, b.slotId, req.user ? req.user.id : null, b.firstName, b.lastName, b.phone, b.email, b.participants, b.notes || null, req.locale]);
      } catch (e) {
        await q(c, 'ROLLBACK TO SAVEPOINT ref');
        if (e.code !== '23505' || e.constraint !== 'bookings_ref_key') throw e;
      }
    }
    if (!booking) throw E.unavailable('BOOKING_REF_UNAVAILABLE');
    await legal.recordAcceptance(c, 'booking', booking.id, accepted, req, booking.email);
    // Admin panel notification (bell + "new bookings" counter) — same transaction, so it exists iff the booking does.
    await q(c, "INSERT INTO admin_notifications (type, payload) VALUES ('booking_created', $1)", [{
      bookingId: booking.id, ref: booking.ref, name: `${booking.first_name} ${booking.last_name}`, phone: booking.phone,
      startsAt: slot.starts_at, participants: booking.participants,
    }]);
    await outbox.enqueue(c, { dedupeKey: `booking_received:${booking.id}`, to: booking.email, template: 'booking_received', locale: booking.locale,
      payload: { ref: booking.ref, startsAt: slot.starts_at, participants: booking.participants, date: localDate(slot.starts_at), time: localTime(slot.starts_at) } });
    return present(booking, slot);
  });
}

const localDate = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
const localTime = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));

function present(b, slot) {
  return { ref: b.ref, status: b.status, participants: b.participants, startsAt: slot.starts_at, endsAt: slot.ends_at,
    service: slot.service_key, firstName: b.first_name, createdAt: b.created_at };
}

async function byRef(ref, req, email) {
  const b = await one(null, `SELECT b.*, s.starts_at, s.ends_at, sv.key AS service_key FROM bookings b
                               JOIN booking_slots s ON s.id = b.slot_id JOIN booking_services sv ON sv.id = s.service_id WHERE b.ref = $1`, [ref]);
  const owner = b && ((req.user && b.user_id === req.user.id) || (email && email.toLowerCase() === b.email.toLowerCase()));
  if (!owner) throw E.notFound('BOOKING_NOT_FOUND');
  return { booking: b, view: present(b, b) };
}

/** T9: cancel → give the seats back on the same slot row. Customers (owner) and administrators (actorId). */
async function cancel(ref, req, email, actorId = null) {
  return withTransaction(async (c) => {
    const b = await one(c, `SELECT b.*, s.starts_at, sv.cancel_window_min FROM bookings b JOIN booking_slots s ON s.id = b.slot_id
                              JOIN booking_services sv ON sv.id = s.service_id WHERE b.ref = $1 FOR UPDATE OF b`, [ref]);
    const owner = b && (actorId || (req.user && b.user_id === req.user.id) || (email && email.toLowerCase() === b.email.toLowerCase()));
    if (!owner) throw E.notFound('BOOKING_NOT_FOUND');
    if (!actorId && b.cancel_window_min != null && new Date(b.starts_at).getTime() - Date.now() < b.cancel_window_min * 60_000) {
      throw E.conflict('CANCEL_WINDOW_PASSED');
    }
    const upd = await one(c, "UPDATE bookings SET status = 'cancelled', status_changed_at = now() WHERE id = $1 AND status = ANY($2) RETURNING id", [b.id, ACTIVE]);
    if (!upd) throw E.conflict('BOOKING_NOT_CANCELLABLE');
    await q(c, 'UPDATE booking_slots SET booked = booked - $2 WHERE id = $1', [b.slot_id, b.participants]);
    await q(c, "UPDATE email_outbox SET status = 'sent', sent_at = now() WHERE dedupe_key = $1 AND status = 'pending'", [`booking_reminder:${b.id}`]); // suppress reminder
    if (actorId) {
      await audit.log(c, { actorId, action: 'booking.status', entity: 'bookings', entityId: b.id, diff: { from: b.status, to: 'cancelled' }, ip: req.ip });
      // Cancellation Policy §6: the visitor is told by e-mail when the laboratory cancels.
      await outbox.enqueue(c, { dedupeKey: `booking_cancelled:${b.id}`, to: b.email, template: 'booking_cancelled', locale: b.locale,
        payload: { ref: b.ref, date: localDate(b.starts_at), time: localTime(b.starts_at) } });
    } else {
      await q(c, "INSERT INTO admin_notifications (type, payload) VALUES ('booking_cancelled_by_customer', $1)", [{ bookingId: b.id, ref: b.ref, name: `${b.first_name} ${b.last_name}`, startsAt: b.starts_at }]);
    }
    return { ref: b.ref, status: 'cancelled' };
  });
}

/**
 * Administrator status change (A1). Only the transitions in TRANSITIONS are allowed; the row is locked so two
 * administrators cannot apply conflicting changes. Confirming sends the confirmation email and schedules the reminder.
 */
async function setStatus(id, status, req) {
  const cur = await one(null, 'SELECT ref, status FROM bookings WHERE id = $1', [id]);
  if (!cur) throw E.notFound('BOOKING_NOT_FOUND');
  if (!(TRANSITIONS[cur.status] || []).includes(status)) throw E.conflict('BOOKING_NOT_UPDATABLE', { from: cur.status, to: status });
  if (status === 'cancelled') await cancel(cur.ref, req, null, req.user.id);
  else {
    await withTransaction(async (c) => {
      const b = await one(c, `SELECT b.*, s.starts_at FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE b.id = $1 FOR UPDATE OF b`, [id]);
      if (!(TRANSITIONS[b.status] || []).includes(status)) throw E.conflict('BOOKING_NOT_UPDATABLE', { from: b.status, to: status });
      await q(c, 'UPDATE bookings SET status = $2, status_changed_at = now(), admin_seen_at = COALESCE(admin_seen_at, now()) WHERE id = $1', [id, status]);
      if (status === 'confirmed') {
        const payload = { ref: b.ref, startsAt: b.starts_at, participants: b.participants, date: localDate(b.starts_at), time: localTime(b.starts_at) };
        await outbox.enqueue(c, { dedupeKey: `booking_confirmation:${b.id}`, to: b.email, template: 'booking_confirmation', locale: b.locale, payload });
        const remindAt = new Date(new Date(b.starts_at).getTime() - 24 * 3600 * 1000);
        if (remindAt.getTime() > Date.now()) {
          await outbox.enqueue(c, { dedupeKey: `booking_reminder:${b.id}`, to: b.email, template: 'booking_reminder', locale: b.locale, payload, sendAfter: remindAt });
        }
      }
      await audit.log(c, { actorId: req.user.id, action: 'booking.status', entity: 'bookings', entityId: id, diff: { from: b.status, to: status }, ip: req.ip });
    });
  }
  return adminDetail(id);
}

/** A1 detail: booking, slot, service and its status history (audit log). */
async function adminDetail(id, { markSeen = false } = {}) {
  if (markSeen) await q(null, 'UPDATE bookings SET admin_seen_at = now() WHERE id = $1 AND admin_seen_at IS NULL', [id]);
  const b = await one(null, `
    SELECT b.id, b.ref, b.status, b.participants, b.first_name, b.last_name, b.phone, b.email, b.notes, b.locale,
           b.created_at, b.updated_at, b.status_changed_at, b.admin_seen_at, b.user_id,
           s.id AS slot_id, s.starts_at, s.ends_at, s.capacity, s.booked, sv.key AS service_key, COALESCE(t.name, sv.key) AS service_name
      FROM bookings b JOIN booking_slots s ON s.id = b.slot_id JOIN booking_services sv ON sv.id = s.service_id
      LEFT JOIN booking_service_translations t ON t.booking_service_id = sv.id AND t.locale = 'hy'
     WHERE b.id = $1`, [id]);
  if (!b) throw E.notFound('BOOKING_NOT_FOUND');
  const history = await many(null, `
    SELECT a.created_at, a.diff, u.email AS actor_email, COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) AS actor_name
      FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
     WHERE a.entity = 'bookings' AND a.entity_id = $1 ORDER BY a.created_at`, [String(id)]);
  return { ...b, transitions: TRANSITIONS[b.status] || [], history };
}

/** RFC 5545 calendar file for 18 "Add to calendar". */
function ics(view) {
  const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Architect of Perfumery//Booking//EN', 'BEGIN:VEVENT',
    `UID:${view.ref}@architect-of-perfumery`, `DTSTAMP:${fmt(Date.now())}`, `DTSTART:${fmt(view.startsAt)}`, `DTEND:${fmt(view.endsAt)}`,
    'SUMMARY:Architect of Perfumery — Laboratory visit', `DESCRIPTION:Booking ${view.ref}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

module.exports = { services, availability, slots, create, byRef, cancel, setStatus, adminDetail, ics, TRANSITIONS, ACTIVE, TZ };
