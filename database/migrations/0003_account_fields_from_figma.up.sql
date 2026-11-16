-- 0003: fields drawn in Figma account screens but missing from the schema (see SCHEMA-CHANGELOG.md).
-- 71 Personal info: "Ծննդյան օր" (birthday)
ALTER TABLE users ADD COLUMN birth_date DATE CHECK (birth_date IS NULL OR birth_date > '1900-01-01');
-- 80 Settings: email notifications, SMS notifications, newsletter, Christmas offers.
-- Marketing toggles are opt-in (false by default); service notifications default on.
ALTER TABLE users
  ADD COLUMN notify_email   BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN notify_sms     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN newsletter     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN holiday_offers BOOLEAN NOT NULL DEFAULT false;
-- 78 Addresses: every address belongs to a user; listing is by user (index exists). Nothing else needed.
