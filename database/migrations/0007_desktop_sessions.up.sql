-- 0007 · Windows Desktop Admin App sessions.
-- The desktop app signs in through the same /auth/login endpoint as the web and mobile clients and receives an
-- opaque bearer token (kept encrypted by the OS on the admin's computer). Sessions are tagged 'desktop' so they can
-- be listed and revoked separately. Additive only: no existing rows change.
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_client_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_client_check CHECK (client IN ('web', 'mobile', 'desktop'));
