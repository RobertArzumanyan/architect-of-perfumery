-- 0009 · Merchant (VPOS) compliance: versioned legal policies in Armenian / Russian / English, recorded policy
-- acceptance for orders and bookings, the business profile (company + contact details + commercial conditions)
-- and Admin-managed payment-system logos. Additive: no existing row is changed except that the placeholder CMS
-- policy pages (Figma 60–65 "Temporary content") are unpublished, because the legal pages now come from the
-- versioned policies below.

-- 1. Russian becomes a supported content locale (storefront under /ru).
ALTER DOMAIN locale_code DROP CONSTRAINT locale_code_check;
ALTER DOMAIN locale_code ADD CONSTRAINT locale_code_check CHECK (VALUE IN ('en', 'hy', 'ru'));

-- 2. Legal policies. Every version holds the full text in all three languages. Drafts are editable; publishing
--    freezes the version (content + the text rendered with the business details at that moment) and supersedes
--    the previously published one. Published/superseded versions are immutable (trigger below), so the text a
--    customer accepted can always be shown again.
CREATE TABLE legal_policies (
  key        TEXT PRIMARY KEY CHECK (key IN ('terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery')),
  sort       SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO legal_policies (key, sort) VALUES
  ('terms', 1), ('privacy', 2), ('personal-data', 3), ('cancellation', 4), ('returns', 5), ('delivery', 6);

CREATE TABLE legal_policy_versions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  policy_key    TEXT NOT NULL REFERENCES legal_policies(key),
  version       INTEGER NOT NULL CHECK (version > 0),
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'superseded')),
  content       JSONB NOT NULL,            -- { hy|ru|en: { title, summary, sections: [{ title, body }] } } with {{tokens}}
  rendered      JSONB,                     -- set when published: same shape, tokens replaced by the business details
  change_note   TEXT,
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  published_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at  TIMESTAMPTZ,
  UNIQUE (policy_key, version),
  CHECK ((status = 'draft') = (published_at IS NULL)),
  CHECK (status = 'draft' OR rendered IS NOT NULL)
);
CREATE UNIQUE INDEX legal_policy_versions_one_draft_uq ON legal_policy_versions (policy_key) WHERE status = 'draft';
CREATE UNIQUE INDEX legal_policy_versions_one_published_uq ON legal_policy_versions (policy_key) WHERE status = 'published';
CREATE TRIGGER legal_policy_versions_updated_at BEFORE UPDATE ON legal_policy_versions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE FUNCTION legal_policy_versions_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'published legal policy versions cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' AND (NEW.content IS DISTINCT FROM OLD.content OR NEW.rendered IS DISTINCT FROM OLD.rendered
      OR NEW.version <> OLD.version OR NEW.policy_key <> OLD.policy_key OR NEW.published_at IS DISTINCT FROM OLD.published_at
      OR NEW.status = 'draft' OR (OLD.status = 'superseded' AND NEW.status <> 'superseded')) THEN
    RAISE EXCEPTION 'published legal policy versions are immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER legal_policy_versions_freeze BEFORE UPDATE OR DELETE ON legal_policy_versions
  FOR EACH ROW EXECUTE FUNCTION legal_policy_versions_freeze();

-- 3. Acceptance records: which published version of which policy was accepted, for which order / booking, when.
CREATE TABLE policy_acceptances (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_type      TEXT NOT NULL CHECK (subject_type IN ('order', 'booking')),
  subject_id        BIGINT NOT NULL,
  policy_key        TEXT NOT NULL REFERENCES legal_policies(key),
  policy_version_id BIGINT NOT NULL REFERENCES legal_policy_versions(id) ON DELETE RESTRICT,
  version           INTEGER NOT NULL,
  user_id           BIGINT REFERENCES users(id) ON DELETE SET NULL,
  email             CITEXT,
  locale            locale_code NOT NULL,
  ip                INET,
  user_agent        TEXT,
  accepted_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subject_type, subject_id, policy_key)
);
CREATE INDEX policy_acceptances_version_idx ON policy_acceptances (policy_version_id);

-- 4. Business profile (one row): the merchant details the bank requires on the website. Every field starts empty —
--    nothing is invented; policies that reference an empty field cannot be published.
CREATE TABLE business_profile (
  id             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  legal_name     JSONB NOT NULL DEFAULT '{}',   -- { hy, ru, en } incl. legal form, e.g. «… ՍՊԸ»
  tax_id         TEXT,                          -- ՀՎՀՀ
  registration_number TEXT,                     -- state registration number
  legal_address  JSONB NOT NULL DEFAULT '{}',   -- { hy, ru, en }
  address        JSONB NOT NULL DEFAULT '{}',   -- place of business / pickup / laboratory { hy, ru, en }
  phone          TEXT,
  email          CITEXT,
  working_hours  JSONB NOT NULL DEFAULT '{}',   -- { hy, ru, en }
  social_links   JSONB NOT NULL DEFAULT '[]',   -- [{ network, url }]
  conditions     JSONB NOT NULL DEFAULT '{}',   -- commercial conditions referenced by the policies (see legal.tokens.js)
  updated_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(social_links) = 'array'),
  CHECK (jsonb_typeof(conditions) = 'object')
);
INSERT INTO business_profile (id) VALUES (1);
CREATE TRIGGER business_profile_updated_at BEFORE UPDATE ON business_profile FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Payment-system logos. Hidden until an administrator uploads the official asset and switches it on; the
--    storefront additionally shows a logo only while its payment method is enabled AND available.
CREATE TABLE payment_brands (
  key        TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name       TEXT NOT NULL,
  method     TEXT NOT NULL CHECK (method IN ('card', 'idram')),
  media_id   BIGINT REFERENCES media(id) ON DELETE SET NULL,
  is_visible BOOLEAN NOT NULL DEFAULT false,
  sort       SMALLINT NOT NULL DEFAULT 0,
  updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT is_visible OR media_id IS NOT NULL)
);
INSERT INTO payment_brands (key, name, method, sort) VALUES
  ('idbank', 'IDBank', 'card', 1), ('arca', 'ArCa', 'card', 2), ('visa', 'Visa', 'card', 3),
  ('mastercard', 'Mastercard', 'card', 4), ('idram', 'Idram', 'idram', 5);
CREATE TRIGGER payment_brands_updated_at BEFORE UPDATE ON payment_brands FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. Laboratory visit: price shown to customers (paid at the visit; online prepayment stays disabled — D13).
ALTER TABLE booking_services ADD COLUMN visit_price_amd INTEGER CHECK (visit_price_amd >= 0);

-- 7. Placeholder CMS policy pages ("Temporary content. Not approved legal text.") are no longer served.
UPDATE cms_pages SET status = 'draft' WHERE slug LIKE 'policies/%' AND is_placeholder AND status = 'published';

-- 8. Russian names for the reference data the checkout and booking pages show (Armenian/English already exist).
INSERT INTO delivery_method_translations (delivery_method_id, locale, name)
  SELECT id, 'ru', CASE key WHEN 'standard' THEN 'Стандартная доставка' WHEN 'pickup' THEN 'Самовывоз из магазина' END
    FROM delivery_methods WHERE key IN ('standard', 'pickup')
  ON CONFLICT DO NOTHING;
INSERT INTO booking_service_translations (booking_service_id, locale, name, description)
  SELECT s.id, 'ru', 'Посещение парфюмерной лаборатории', NULL FROM booking_services s WHERE s.key = 'lab_visit'
  ON CONFLICT DO NOTHING;
INSERT INTO gift_wrap_option_translations (gift_wrap_option_id, locale, name)
  SELECT id, 'ru', CASE key WHEN 'standard' THEN 'Подарочная упаковка' WHEN 'fir' THEN 'Ель' WHEN 'gold_dots' THEN 'Золотые точки'
                            WHEN 'gold_stars' THEN 'Золотые звёзды' WHEN 'snowflakes' THEN 'Снежинки' END
    FROM gift_wrap_options WHERE key IN ('standard', 'fir', 'gold_dots', 'gold_stars', 'snowflakes')
  ON CONFLICT DO NOTHING;

-- 9. Permissions: edit drafts / business details / logos, and publish policies (administrators).
INSERT INTO permissions (key) VALUES ('legal.manage'), ('legal.publish') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = 'administrator' AND p.key IN ('legal.manage', 'legal.publish')
  ON CONFLICT DO NOTHING;
