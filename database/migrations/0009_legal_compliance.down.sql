-- Reverts 0009. Refuses (instead of deleting legal records) once a policy was published or accepted, or when
-- Russian-language data exists that the old locale constraint would reject.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM legal_policy_versions WHERE status <> 'draft') OR EXISTS (SELECT 1 FROM policy_acceptances) THEN
    RAISE EXCEPTION '0009 down: published legal policies or acceptance records exist; they are legal evidence and are not deleted';
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE locale = 'ru') OR EXISTS (SELECT 1 FROM bookings WHERE locale = 'ru')
     OR EXISTS (SELECT 1 FROM users WHERE preferred_locale = 'ru') OR EXISTS (SELECT 1 FROM email_outbox WHERE locale = 'ru') THEN
    RAISE EXCEPTION '0009 down: orders, bookings, users or e-mails in Russian exist';
  END IF;
END $$;

DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE key IN ('legal.manage', 'legal.publish'));
DELETE FROM permissions WHERE key IN ('legal.manage', 'legal.publish');

-- Russian rows added by 0009 or later through the Admin Panel (translations only; the base rows stay).
DELETE FROM delivery_method_translations WHERE locale = 'ru';
DELETE FROM booking_service_translations WHERE locale = 'ru';
DELETE FROM gift_wrap_option_translations WHERE locale = 'ru';
DELETE FROM category_translations WHERE locale = 'ru';
DELETE FROM collection_translations WHERE locale = 'ru';
DELETE FROM product_translations WHERE locale = 'ru';
DELETE FROM cms_page_translations WHERE locale = 'ru';
DELETE FROM homepage_section_translations WHERE locale = 'ru';
DELETE FROM gift_card_design_translations WHERE locale = 'ru';
DELETE FROM note_translations WHERE locale = 'ru';
DELETE FROM notification_template_translations WHERE locale = 'ru';
DELETE FROM promotion_translations WHERE locale = 'ru';
DELETE FROM scent_family_translations WHERE locale = 'ru';

UPDATE cms_pages SET status = 'published' WHERE slug LIKE 'policies/%' AND is_placeholder AND status = 'draft';
ALTER TABLE booking_services DROP COLUMN IF EXISTS visit_price_amd;

DROP TABLE IF EXISTS payment_brands;
DROP TABLE IF EXISTS business_profile;
DROP TABLE IF EXISTS policy_acceptances;
DROP TABLE IF EXISTS legal_policy_versions;
DROP FUNCTION IF EXISTS legal_policy_versions_freeze();
DROP TABLE IF EXISTS legal_policies;

ALTER DOMAIN locale_code DROP CONSTRAINT locale_code_check;
ALTER DOMAIN locale_code ADD CONSTRAINT locale_code_check CHECK (VALUE IN ('en', 'hy'));
