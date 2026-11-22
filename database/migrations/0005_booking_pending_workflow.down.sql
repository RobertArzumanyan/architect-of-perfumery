-- Reverts 0005 without deleting any booking: pending requests become 'confirmed' (the pre-0005 meaning of a stored booking).
DROP INDEX IF EXISTS bookings_created_idx;
DROP INDEX IF EXISTS bookings_unseen_idx;
DROP INDEX IF EXISTS bookings_status_created_idx;
UPDATE bookings SET status = 'confirmed' WHERE status = 'pending';
ALTER TABLE bookings DROP COLUMN IF EXISTS status_changed_at;
ALTER TABLE bookings DROP COLUMN IF EXISTS admin_seen_at;
ALTER TABLE bookings ALTER COLUMN status SET DEFAULT 'confirmed';
ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('held','confirmed','cancelled','completed','no_show','expired'));
