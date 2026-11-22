-- Reverting keeps every session usable: desktop sessions become bearer ("mobile") sessions instead of being deleted.
UPDATE sessions SET client = 'mobile' WHERE client = 'desktop';
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_client_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_client_check CHECK (client IN ('web', 'mobile'));
