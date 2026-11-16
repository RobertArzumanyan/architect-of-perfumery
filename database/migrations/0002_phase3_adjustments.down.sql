DROP INDEX IF EXISTS product_translations_subtitle_trgm;
DROP INDEX IF EXISTS gift_cards_recipient_email_idx;
DROP TABLE IF EXISTS business_rules;
ALTER TABLE orders DROP COLUMN IF EXISTS cancel_reason;
DROP TABLE IF EXISTS cart_applied_gift_cards;
ALTER TABLE users DROP COLUMN IF EXISTS failed_login_count, DROP COLUMN IF EXISTS locked_until;
ALTER TABLE sessions DROP COLUMN IF EXISTS client, DROP COLUMN IF EXISTS csrf_token, DROP COLUMN IF EXISTS user_agent,
  DROP COLUMN IF EXISTS ip, DROP COLUMN IF EXISTS created_at, DROP COLUMN IF EXISTS last_seen_at;
ALTER TABLE payment_events DROP CONSTRAINT payment_events_no_pan;
ALTER TABLE payment_events ADD CONSTRAINT payment_events_no_pan
  CHECK (payload_redacted::text !~ '[0-9]{13,19}'
     AND payload_redacted::text !~* '"(cvv|cvc|cvv2|pan|card_?number|expiry|exp_?date|password|secret)"');
DROP FUNCTION IF EXISTS contains_card_number(TEXT);
DROP FUNCTION IF EXISTS luhn_valid(TEXT);
