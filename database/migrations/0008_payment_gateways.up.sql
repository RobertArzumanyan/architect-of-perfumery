-- 0008 · Card payment gateway infrastructure (Admin-configurable gateways, verified payment lifecycle).
-- Additive: existing orders, payments and events are preserved; new columns get safe defaults.

-- 1. Gateway configurations, one row per adapter (mock, ameriabank, arca, …). Secrets are stored ONLY as
--    AES-256-GCM ciphertext (key from the PAYMENT_CONFIG_KEY environment variable, never in the database).
CREATE TABLE payment_gateway_configs (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gateway            TEXT NOT NULL UNIQUE CHECK (gateway ~ '^[a-z][a-z0-9_]{1,30}$'),
  mode               TEXT NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'production')),
  is_active          BOOLEAN NOT NULL DEFAULT false,
  public_config      JSONB NOT NULL DEFAULT '{}',          -- non-secret parameters (merchant id, terminal id, …)
  secrets_ciphertext TEXT,                                  -- "v1:<keyId>:<iv>:<tag>:<data>" (base64), NULL = none
  secret_fields      TEXT[] NOT NULL DEFAULT '{}',          -- which secret fields are set (names only)
  last_test_at       TIMESTAMPTZ,
  last_test_ok       BOOLEAN,
  last_test_message  TEXT,
  updated_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (public_config::text !~* '"[a-z_]*(password|secret|api_?key|private)[a-z_]*"\s*:')
);
CREATE UNIQUE INDEX payment_gateway_configs_one_active_uq ON payment_gateway_configs ((true)) WHERE is_active;

-- 2. Payment attempts: verified lifecycle columns.
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('created', 'pending', 'processing', 'paid', 'failed', 'cancelled', 'expired', 'refunded', 'partially_refunded'));
ALTER TABLE payments
  ADD COLUMN payment_ref        UUID NOT NULL DEFAULT gen_random_uuid(),   -- our unique, unguessable transaction id
  ADD COLUMN gateway            TEXT,                                     -- adapter key for card_gateway payments
  ADD COLUMN gateway_mode       TEXT CHECK (gateway_mode IN ('test', 'production')),
  ADD COLUMN currency           CHAR(3) NOT NULL DEFAULT 'AMD' CHECK (currency = 'AMD'),
  ADD COLUMN redirect_url       TEXT,                                     -- bank hosted page of this attempt
  ADD COLUMN expires_at         TIMESTAMPTZ,
  ADD COLUMN verified_at        TIMESTAMPTZ,                              -- last successful server-side verification
  ADD COLUMN verified_status    TEXT,                                     -- status reported by the bank at that time
  ADD COLUMN verify_attempts    INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN next_verify_at     TIMESTAMPTZ,                              -- reconciliation schedule (back-off)
  ADD COLUMN last_verify_error  TEXT,
  ADD COLUMN provider_response  JSONB,                                    -- last verified bank response (redacted)
  ADD COLUMN refunded_amd       amd NOT NULL DEFAULT 0;
ALTER TABLE payments ADD CONSTRAINT payments_payment_ref_uq UNIQUE (payment_ref);
ALTER TABLE payments ADD CONSTRAINT payments_provider_response_no_pan
  CHECK (provider_response IS NULL OR NOT contains_card_number(provider_response::text));
CREATE INDEX payments_reconcile_idx ON payments (next_verify_at) WHERE status IN ('created', 'pending', 'processing', 'expired');
CREATE INDEX payments_created_idx ON payments (created_at DESC);
CREATE INDEX payments_gateway_idx ON payments (gateway, status);

-- 3. Status history of every payment attempt (written by a trigger, so no code path can skip it).
CREATE TABLE payment_status_history (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id  BIGINT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  source      TEXT NOT NULL DEFAULT 'system',   -- checkout | callback | return | verification | job | admin | system
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payment_status_history_payment_idx ON payment_status_history (payment_id, id);

CREATE FUNCTION payments_status_history_trg() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO payment_status_history (payment_id, from_status, to_status, source, note)
    VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.status END, NEW.status,
            COALESCE(NULLIF(current_setting('aop.payment_source', true), ''), 'system'),
            NULLIF(current_setting('aop.payment_note', true), ''));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER payments_status_history AFTER INSERT OR UPDATE OF status ON payments
  FOR EACH ROW EXECUTE FUNCTION payments_status_history_trg();

-- 4. Refunds (recorded as confirmed only when the provider confirms them).
CREATE TABLE payment_refunds (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id         BIGINT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  amount_amd         amd NOT NULL CHECK (amount_amd > 0),
  status             TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'succeeded', 'failed', 'uncertain')),
  provider_refund_id TEXT,
  reason             TEXT,
  failure_message    TEXT,
  requested_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at       TIMESTAMPTZ
);
CREATE INDEX payment_refunds_payment_idx ON payment_refunds (payment_id);
-- one refund in flight per payment (no double refunds)
CREATE UNIQUE INDEX payment_refunds_one_open_uq ON payment_refunds (payment_id) WHERE status IN ('requested', 'uncertain');

-- 5. Development/test-only simulated bank used by the "mock" gateway adapter. It plays the role of the bank's
--    own database (hosted page + status API). Never used when NODE_ENV=production.
CREATE TABLE payment_mock_gateway_transactions (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bank_payment_id   TEXT NOT NULL UNIQUE,
  merchant_id       TEXT NOT NULL,
  merchant_order_id TEXT NOT NULL UNIQUE,            -- our payment_ref (idempotent creation)
  amount_amd        INTEGER NOT NULL CHECK (amount_amd > 0),
  currency          CHAR(3) NOT NULL,
  description       TEXT,
  return_url        TEXT NOT NULL,
  callback_url      TEXT,
  status            TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'declined', 'cancelled', 'refunded', 'partially_refunded')),
  refunded_amd      INTEGER NOT NULL DEFAULT 0,
  simulate          TEXT,                            -- test hook: 'status_timeout' | 'status_error' | 'amount_mismatch'
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Status sources of order history: verification by the server and the reconciliation job are payment-driven.
ALTER TABLE order_status_history DROP CONSTRAINT IF EXISTS order_status_history_source_check;
ALTER TABLE order_status_history ADD CONSTRAINT order_status_history_source_check
  CHECK (source IN ('customer', 'admin', 'payment_callback', 'payment_verification', 'job'));

-- 7. Permission to view payment transactions without being able to change gateway settings.
INSERT INTO permissions (key) VALUES ('payments.view') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = 'administrator' AND p.key = 'payments.view'
  ON CONFLICT DO NOTHING;
