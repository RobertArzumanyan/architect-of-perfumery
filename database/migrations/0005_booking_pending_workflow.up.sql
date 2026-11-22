-- 0005: Booking request workflow (Pending → Confirmed → Completed / Cancelled) and admin "new booking" tracking.
--
-- Until now a booking was stored directly as 'confirmed', so the administrator had nothing to confirm and
-- could not tell new requests from handled ones. From now on:
--   * every new booking starts as 'pending' (its seats are already held on the slot, so nobody can overbook);
--   * the administrator confirms or cancels it; confirmed visits are later marked completed / no-show;
--   * admin_seen_at is NULL until an administrator has opened the booking → "New" badge + counters;
--   * status_changed_at records the last status transition (shown in the admin detail view).
-- Existing rows are kept exactly as they are (no row is deleted or re-statused).

ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending','held','confirmed','cancelled','completed','no_show','expired'));
ALTER TABLE bookings ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE bookings
  ADD COLUMN admin_seen_at     TIMESTAMPTZ,
  ADD COLUMN status_changed_at TIMESTAMPTZ;

-- Bookings that existed before this migration were already "handled" by the old flow: not new.
UPDATE bookings SET admin_seen_at = created_at, status_changed_at = updated_at WHERE admin_seen_at IS NULL;

CREATE INDEX bookings_status_created_idx ON bookings (status, created_at DESC);
CREATE INDEX bookings_unseen_idx ON bookings (created_at DESC) WHERE admin_seen_at IS NULL;
CREATE INDEX bookings_created_idx ON bookings (created_at DESC);

-- "Request received" email sent when a booking is created (the confirmation email is now sent when an administrator confirms).
INSERT INTO notification_templates (key, channel) VALUES ('booking_received', 'email') ON CONFLICT (key, channel) DO NOTHING;
