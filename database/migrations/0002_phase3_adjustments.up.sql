-- 0002: Phase 3 adjustments. Every change is listed with its reason in docs/database/SCHEMA-CHANGELOG.md.

-- (1) DEFECT FIX. The payment_events_no_pan CHECK rejected ANY 13–19 digit run, which also matches
--     millisecond timestamps (13 digits) and long numeric provider transaction ids. It is replaced by
--     a check that rejects only digit runs that pass the Luhn checksum (i.e. plausible card numbers).
CREATE FUNCTION luhn_valid(digits TEXT) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE s INT := 0; d INT; i INT; n INT := length(digits); dbl BOOLEAN := false;
BEGIN
  FOR i IN REVERSE n..1 LOOP
    d := substr(digits, i, 1)::INT;
    IF dbl THEN d := d * 2; IF d > 9 THEN d := d - 9; END IF; END IF;
    s := s + d; dbl := NOT dbl;
  END LOOP;
  RETURN s % 10 = 0;
END $$;

CREATE FUNCTION contains_card_number(t TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT EXISTS (SELECT 1 FROM regexp_matches(t, '(?<![0-9])([0-9]{13,19})(?![0-9])', 'g') m
                 WHERE luhn_valid(m[1]));
$$;

ALTER TABLE payment_events DROP CONSTRAINT payment_events_no_pan;
ALTER TABLE payment_events ADD CONSTRAINT payment_events_no_pan
  CHECK (NOT contains_card_number(payload_redacted::text)
     AND payload_redacted::text !~* '"(cvv|cvc|cvv2|pan|card_?number|expiry|exp_?date|password|secret)"');

-- (2) Sessions serve web (cookie) and mobile (bearer) clients. ADR-001 §2.
ALTER TABLE sessions
  ADD COLUMN client       TEXT NOT NULL DEFAULT 'web' CHECK (client IN ('web','mobile')),
  ADD COLUMN csrf_token   TEXT,
  ADD COLUMN user_agent   TEXT,
  ADD COLUMN ip           INET,
  ADD COLUMN created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- (3) Login lockout (Phase 2 §B.3 "login rate-limit and lockout").
ALTER TABLE users
  ADD COLUMN failed_login_count SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until       TIMESTAMPTZ;

-- (4) Gift cards applied to a cart before checkout (Phase 2 API: POST /cart/gift-card).
CREATE TABLE cart_applied_gift_cards (
  cart_id      BIGINT NOT NULL REFERENCES carts(id)      ON DELETE CASCADE,
  gift_card_id BIGINT NOT NULL REFERENCES gift_cards(id) ON DELETE CASCADE,
  applied_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cart_id, gift_card_id)
);

-- (5) Order cancellation reason (needed by the hold-expiry job and admin cancellations).
ALTER TABLE orders ADD COLUMN cancel_reason TEXT;

-- (6) Open business decisions as data, not code. ADR-001 §4.
CREATE TABLE business_rules (
  key          TEXT PRIMARY KEY,
  value        JSONB NOT NULL,
  decision_id  TEXT NOT NULL,                 -- 'D19', 'D29', …
  description  TEXT NOT NULL,
  approved     BOOLEAN NOT NULL DEFAULT false,  -- false = Phase 2 proposal, awaiting owner approval
  updated_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER business_rules_updated_at BEFORE UPDATE ON business_rules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- (7) Gift-card code lookups must be constant-time-ish and unique: code_hash already UNIQUE. Add a
--     lookup index for active cards by recipient email (account page 76 lists cards sent to me).
CREATE INDEX gift_cards_recipient_email_idx ON gift_cards (recipient_email) WHERE status = 'active';

-- (8) Full-text-ish product search needs subtitle too (header search popup 32 searches name + subtitle).
CREATE INDEX product_translations_subtitle_trgm ON product_translations USING gin (subtitle gin_trgm_ops);
