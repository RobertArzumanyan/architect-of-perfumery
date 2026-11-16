'use strict';
/**
 * Materialises booking_slots from weekly availability rules (Phase 2 §C.9). Idempotent:
 * ON CONFLICT (service_id, starts_at) DO NOTHING, so concurrent generators cannot duplicate slots.
 * Times are interpreted in Asia/Yerevan (the studio's local time).
 */
const { q, many } = require('../../database/db');

async function generate(client, serviceId, fromDate, toDate) {
  // One set-based statement: expand days × rules × slot starts, skip blackouts.
  const res = await q(client, `
    INSERT INTO booking_slots (service_id, starts_at, ends_at, capacity)
    SELECT r.service_id, st, st + make_interval(mins => s.duration_min), COALESCE(r.capacity, s.default_capacity)
      FROM booking_availability_rules r
      JOIN booking_services s ON s.id = r.service_id AND s.is_active
      CROSS JOIN LATERAL generate_series($2::date, $3::date, interval '1 day') d
      CROSS JOIN LATERAL generate_series(
          (d::date + r.start_time) AT TIME ZONE 'Asia/Yerevan',
          (d::date + r.end_time) AT TIME ZONE 'Asia/Yerevan' - make_interval(mins => s.duration_min),
          make_interval(mins => r.slot_minutes)) st
     WHERE r.service_id = $1
       AND EXTRACT(ISODOW FROM d) = r.weekday
       AND (r.valid_from IS NULL OR d::date >= r.valid_from) AND (r.valid_to IS NULL OR d::date <= r.valid_to)
       AND NOT EXISTS (SELECT 1 FROM booking_blackouts b WHERE (b.service_id IS NULL OR b.service_id = r.service_id)
                        AND b.period && tstzrange(st, st + make_interval(mins => s.duration_min)))
    ON CONFLICT (service_id, starts_at) DO NOTHING`, [serviceId, fromDate, toDate]);
  return res.rowCount;
}

async function generateAll(client, fromDate, toDate) {
  const services = await many(client, 'SELECT id FROM booking_services WHERE is_active');
  let n = 0;
  for (const s of services) n += await generate(client, s.id, fromDate, toDate);
  return n;
}

module.exports = { generate, generateAll };
