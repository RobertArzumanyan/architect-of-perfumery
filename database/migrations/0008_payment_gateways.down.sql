-- Reverts 0008. Refuses (instead of deleting data) when payments already use the new statuses.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM payments WHERE status IN ('processing', 'expired')) THEN
    RAISE EXCEPTION '0008 down: payments with status processing/expired exist; resolve them first';
  END IF;
END $$;
DELETE FROM role_permissions WHERE permission_id = (SELECT id FROM permissions WHERE key = 'payments.view');
DELETE FROM permissions WHERE key = 'payments.view';
ALTER TABLE order_status_history DROP CONSTRAINT IF EXISTS order_status_history_source_check;
ALTER TABLE order_status_history ADD CONSTRAINT order_status_history_source_check
  CHECK (source IN ('customer', 'admin', 'payment_callback', 'job'));
DROP TABLE IF EXISTS payment_mock_gateway_transactions;
DROP TABLE IF EXISTS payment_refunds;
DROP TRIGGER IF EXISTS payments_status_history ON payments;
DROP FUNCTION IF EXISTS payments_status_history_trg();
DROP TABLE IF EXISTS payment_status_history;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_provider_response_no_pan;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_ref_uq;
DROP INDEX IF EXISTS payments_reconcile_idx;
DROP INDEX IF EXISTS payments_created_idx;
DROP INDEX IF EXISTS payments_gateway_idx;
ALTER TABLE payments
  DROP COLUMN IF EXISTS payment_ref, DROP COLUMN IF EXISTS gateway, DROP COLUMN IF EXISTS gateway_mode,
  DROP COLUMN IF EXISTS currency, DROP COLUMN IF EXISTS redirect_url, DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS verified_at, DROP COLUMN IF EXISTS verified_status, DROP COLUMN IF EXISTS verify_attempts, DROP COLUMN IF EXISTS next_verify_at,
  DROP COLUMN IF EXISTS last_verify_error, DROP COLUMN IF EXISTS provider_response, DROP COLUMN IF EXISTS refunded_amd;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('created', 'pending', 'paid', 'failed', 'cancelled', 'refunded', 'partially_refunded'));
DROP TABLE IF EXISTS payment_gateway_configs;
