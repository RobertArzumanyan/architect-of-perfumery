-- 0010 · E-mail address verification after registration (QA request). One-time links, stored only as SHA-256
-- hashes (same pattern as password_resets). Additive: existing users keep signing in as before; their
-- users.email_verified_at (present since 0001) simply stays NULL until they confirm.
CREATE TABLE email_verifications (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email       CITEXT NOT NULL,                 -- the address the link was sent to
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_verifications_user_idx ON email_verifications (user_id, created_at DESC);
