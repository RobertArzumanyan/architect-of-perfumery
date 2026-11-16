-- =====================================================================
-- AOP: Architect of Perfumery. DATABASE SCHEMA, REVISION 2 (Phase 2 review draft)
-- Target: PostgreSQL 16. This is a review artifact, validated by
-- loading it into a clean PostgreSQL 16 instance; it is not yet a migration.
-- In Phase 3 it is split into numbered migrations (see §M of the architecture).
--
-- Conventions
--   * ids: BIGINT GENERATED ALWAYS AS IDENTITY
--   * money: INTEGER AMD (domain amd), never floats
--   * enums: TEXT + CHECK (cheaper to evolve than PG enums)
--   * every FK states its ON DELETE rule explicitly (see §L of the architecture)
--   * "-- Dxx" marks a column whose behaviour depends on an open business decision
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE DOMAIN amd         AS INTEGER CHECK (VALUE >= 0);
CREATE DOMAIN locale_code AS TEXT    CHECK (VALUE IN ('en','hy'));

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ---------------------------------------------------------------------
-- 1. Identity & access
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email             CITEXT NOT NULL UNIQUE,
  password_hash     TEXT   NOT NULL,
  first_name        TEXT   NOT NULL DEFAULT '',
  last_name         TEXT   NOT NULL DEFAULT '',
  phone             TEXT,
  preferred_locale  locale_code NOT NULL DEFAULT 'en',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  email_verified_at TIMESTAMPTZ,                                   -- D19
  last_login_at     TIMESTAMPTZ,
  anonymized_at     TIMESTAMPTZ,       -- users are anonymized, never hard-deleted (orders keep integrity)
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key        TEXT NOT NULL UNIQUE,              -- 'administrator', 'editor' (Figma A5); more via D23
  name       TEXT NOT NULL,
  is_system  BOOLEAN NOT NULL DEFAULT false,    -- system roles cannot be deleted
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE permissions (
  id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key TEXT NOT NULL UNIQUE                      -- e.g. 'orders.manage', 'theme.toggle'
);
CREATE TABLE role_permissions (
  role_id       BIGINT NOT NULL REFERENCES roles(id)       ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE user_roles (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,  -- cannot drop a role still assigned
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE sessions (
  sid        TEXT PRIMARY KEY,
  user_id    BIGINT REFERENCES users(id) ON DELETE CASCADE,
  data       JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
CREATE INDEX sessions_user_idx    ON sessions (user_id);

CREATE TABLE password_resets (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,            -- only the SHA-256 of the token is stored
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user_idx ON password_resets (user_id);

CREATE TABLE admin_invitations (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email       CITEXT NOT NULL,
  role_id     BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  invited_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- at most one open invitation per email
CREATE UNIQUE INDEX admin_invitations_open_uq ON admin_invitations (email) WHERE accepted_at IS NULL;

CREATE TABLE addresses (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        TEXT,
  first_name   TEXT NOT NULL,
  last_name    TEXT NOT NULL,
  phone        TEXT NOT NULL,
  city         TEXT NOT NULL,
  address_line TEXT NOT NULL,
  is_default   BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses (user_id);
CREATE UNIQUE INDEX addresses_one_default_uq ON addresses (user_id) WHERE is_default;

CREATE TABLE audit_log (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  entity_id     TEXT,
  diff          JSONB,                       -- secrets are redacted before insert
  ip            INET,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_idx ON audit_log (entity, entity_id);
CREATE INDEX audit_log_created_idx ON audit_log (created_at);

-- ---------------------------------------------------------------------
-- 2. Media
-- ---------------------------------------------------------------------
CREATE TABLE media (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  url            TEXT NOT NULL UNIQUE,
  mime           TEXT NOT NULL,
  width          INTEGER,
  height         INTEGER,
  alt_en         TEXT,
  alt_hy         TEXT,
  source         TEXT NOT NULL CHECK (source IN ('figma','upload')),
  figma_node_id  TEXT,                       -- traceability to the Figma layer
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  uploaded_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. Catalog
-- ---------------------------------------------------------------------
CREATE TABLE scent_families (
  id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key  TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE scent_family_translations (
  scent_family_id BIGINT NOT NULL REFERENCES scent_families(id) ON DELETE CASCADE,
  locale          locale_code NOT NULL,
  name            TEXT NOT NULL,
  PRIMARY KEY (scent_family_id, locale)
);
CREATE TABLE notes (
  id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key TEXT NOT NULL UNIQUE
);
CREATE TABLE note_translations (
  note_id BIGINT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  locale  locale_code NOT NULL,
  name    TEXT NOT NULL,
  PRIMARY KEY (note_id, locale)
);
CREATE TABLE categories (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  parent_id  BIGINT REFERENCES categories(id) ON DELETE RESTRICT,
  sort       INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE category_translations (
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  locale      locale_code NOT NULL,
  name        TEXT NOT NULL,
  PRIMARY KEY (category_id, locale)
);
CREATE TABLE collections (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE,
  cover_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  is_holiday     BOOLEAN NOT NULL DEFAULT false,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  sort           INTEGER NOT NULL DEFAULT 0,
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE collection_translations (
  collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  locale        locale_code NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  PRIMARY KEY (collection_id, locale)
);

CREATE TABLE products (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  gender          TEXT CHECK (gender IN ('women','men','unisex')),
  concentration   TEXT,                                -- 'parfum', 'edp' (Figma filter values)
  scent_family_id BIGINT REFERENCES scent_families(id) ON DELETE SET NULL,
  intensity       TEXT CHECK (intensity IN ('light','medium','dense')),
  longevity_pct   SMALLINT CHECK (longevity_pct BETWEEN 0 AND 100),
  intensity_pct   SMALLINT CHECK (intensity_pct BETWEEN 0 AND 100),
  is_new          BOOLEAN NOT NULL DEFAULT false,
  is_bestseller   BOOLEAN NOT NULL DEFAULT false,
  is_gift_suggestion BOOLEAN NOT NULL DEFAULT false,   -- Christmas "Նվերի համար" ribbon
  is_placeholder  BOOLEAN NOT NULL DEFAULT false,      -- D01
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX products_status_idx ON products (status);
CREATE TABLE product_translations (
  product_id        BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale            locale_code NOT NULL,
  name              TEXT NOT NULL,
  subtitle          TEXT,
  short_description TEXT,
  character_text    TEXT,
  usage_tips        TEXT,
  PRIMARY KEY (product_id, locale)
);
CREATE INDEX product_translations_name_trgm ON product_translations USING gin (name gin_trgm_ops);

CREATE TABLE product_variants (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id           BIGINT NOT NULL REFERENCES products(id) ON DELETE RESTRICT, -- products are archived, not deleted
  volume_ml            SMALLINT NOT NULL CHECK (volume_ml > 0),
  sku                  TEXT NOT NULL UNIQUE,
  price_amd            amd NOT NULL,
  compare_at_price_amd amd,
  is_active            BOOLEAN NOT NULL DEFAULT true,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, volume_ml),
  UNIQUE (id, product_id)          -- target for composite FKs that must keep variant/product consistent
);

CREATE TABLE inventory (
  variant_id          BIGINT PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  on_hand             INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved            INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT inventory_reserved_le_on_hand CHECK (reserved <= on_hand)   -- last-line oversell guard
);

CREATE TABLE product_images (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  media_id   BIGINT NOT NULL REFERENCES media(id)    ON DELETE RESTRICT,
  sort       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (product_id, media_id)
);
CREATE TABLE product_categories (
  product_id  BIGINT NOT NULL REFERENCES products(id)   ON DELETE CASCADE,
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);
CREATE INDEX product_categories_cat_idx ON product_categories (category_id);
CREATE TABLE product_collections (
  product_id    BIGINT NOT NULL REFERENCES products(id)    ON DELETE CASCADE,
  collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  sort          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, collection_id)
);
CREATE INDEX product_collections_col_idx ON product_collections (collection_id);
CREATE TABLE product_notes (
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  note_id    BIGINT NOT NULL REFERENCES notes(id)    ON DELETE RESTRICT,
  tier       TEXT NOT NULL CHECK (tier IN ('top','heart','base')),
  sort       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, note_id, tier)
);
CREATE INDEX product_notes_note_idx ON product_notes (note_id);

CREATE TABLE reviews (                                                    -- D17
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id     BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id        BIGINT REFERENCES users(id) ON DELETE SET NULL,
  rating         SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title          TEXT,
  body           TEXT,
  author_display TEXT NOT NULL,
  locale         locale_code NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reviews_product_idx ON reviews (product_id, status);

CREATE TABLE wishlist_items (
  user_id    BIGINT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

-- ---------------------------------------------------------------------
-- 4. Gift wrap, gift-card designs, delivery
-- ---------------------------------------------------------------------
CREATE TABLE gift_wrap_options (                                          -- D10
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key        TEXT NOT NULL UNIQUE,
  price_amd  amd NOT NULL DEFAULT 0,
  media_id   BIGINT REFERENCES media(id) ON DELETE SET NULL,
  theme      TEXT NOT NULL DEFAULT 'any' CHECK (theme IN ('any','christmas')),
  is_active  BOOLEAN NOT NULL DEFAULT true,
  sort       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE gift_wrap_option_translations (
  gift_wrap_option_id BIGINT NOT NULL REFERENCES gift_wrap_options(id) ON DELETE CASCADE,
  locale      locale_code NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  PRIMARY KEY (gift_wrap_option_id, locale)
);
CREATE TABLE gift_card_designs (                                          -- D10, D16
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key       TEXT NOT NULL UNIQUE,      -- green, wood, white; christmas: emerald, gold, snow, burgundy
  media_id  BIGINT REFERENCES media(id) ON DELETE SET NULL,
  theme     TEXT NOT NULL DEFAULT 'any' CHECK (theme IN ('any','christmas')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort      INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE gift_card_design_translations (
  gift_card_design_id BIGINT NOT NULL REFERENCES gift_card_designs(id) ON DELETE CASCADE,
  locale locale_code NOT NULL,
  name   TEXT NOT NULL,
  PRIMARY KEY (gift_card_design_id, locale)
);
CREATE TABLE delivery_methods (                                           -- D09
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key           TEXT NOT NULL UNIQUE CHECK (key IN ('standard','pickup')),  -- Figma A9 / checkout
  price_amd     amd NOT NULL DEFAULT 0,
  free_from_amd amd,
  requires_address BOOLEAN NOT NULL DEFAULT true,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  sort          INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE delivery_method_translations (
  delivery_method_id BIGINT NOT NULL REFERENCES delivery_methods(id) ON DELETE CASCADE,
  locale locale_code NOT NULL,
  name   TEXT NOT NULL,
  info   TEXT,
  PRIMARY KEY (delivery_method_id, locale)
);
CREATE TABLE delivery_zones (                                             -- only if D09 needs zones
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  delivery_method_id BIGINT NOT NULL REFERENCES delivery_methods(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  price_amd          amd NOT NULL,
  UNIQUE (delivery_method_id, name)
);

-- ---------------------------------------------------------------------
-- 5. Promotions (Buy 5 Get 1) & promo codes
-- ---------------------------------------------------------------------
CREATE TABLE promotions (
  id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type                   TEXT NOT NULL DEFAULT 'buy_x_get_y' CHECK (type IN ('buy_x_get_y')),
  name                   TEXT NOT NULL,
  is_enabled             BOOLEAN NOT NULL DEFAULT false,
  starts_at              TIMESTAMPTZ NOT NULL,
  ends_at                TIMESTAMPTZ NOT NULL,
  buy_qty                SMALLINT NOT NULL DEFAULT 5 CHECK (buy_qty >= 1),
  get_qty                SMALLINT NOT NULL DEFAULT 1 CHECK (get_qty >= 1),
  count_mode             TEXT NOT NULL DEFAULT 'units'
                         CHECK (count_mode IN ('units','distinct_products')),            -- D03
  repeatable             BOOLEAN NOT NULL DEFAULT true,                                  -- D02/D03
  max_free_per_order     SMALLINT CHECK (max_free_per_order IS NULL OR max_free_per_order >= 1),
  gift_selection_rule    TEXT NOT NULL DEFAULT 'cheapest_in_group'
                         CHECK (gift_selection_rule IN ('cheapest_in_cart','cheapest_in_group','designated')), -- D02
  out_of_stock_behaviour TEXT NOT NULL DEFAULT 'no_gift'
                         CHECK (out_of_stock_behaviour IN ('substitute','no_gift')),     -- D05
  stack_with_promo_codes BOOLEAN NOT NULL DEFAULT false,                                 -- D04
  version                INTEGER NOT NULL DEFAULT 1,     -- bumped on any rule/eligibility change
  created_by             BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- proposal (needs approval): at most one ENABLED campaign of a type active at any instant
  CONSTRAINT promotions_no_overlap EXCLUDE USING gist
    (type WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (is_enabled)
);
CREATE TABLE promotion_translations (
  promotion_id         BIGINT NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  locale               locale_code NOT NULL,
  title                TEXT NOT NULL,
  banner_text_locked   TEXT,                                                          -- D11
  banner_text_unlocked TEXT,                                                          -- D11
  terms_text           TEXT,
  PRIMARY KEY (promotion_id, locale)
);
-- Eligibility. variant_id NULL means "every volume of this product".
CREATE TABLE promotion_eligible_products (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promotion_id BIGINT NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  product_id   BIGINT NOT NULL REFERENCES products(id)   ON DELETE CASCADE,
  variant_id   BIGINT,
  -- the variant must belong to the product
  FOREIGN KEY (variant_id, product_id) REFERENCES product_variants(id, product_id) ON DELETE CASCADE
);
-- correction #3: NULL-safe uniqueness
CREATE UNIQUE INDEX pep_product_wide_uq ON promotion_eligible_products (promotion_id, product_id)
  WHERE variant_id IS NULL;
CREATE UNIQUE INDEX pep_variant_uq      ON promotion_eligible_products (promotion_id, product_id, variant_id)
  WHERE variant_id IS NOT NULL;
CREATE INDEX pep_product_idx ON promotion_eligible_products (product_id);
-- forbid mixing a product-wide row with variant rows for the same product (ambiguous intent)
CREATE FUNCTION pep_no_mixed_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pep:' || NEW.promotion_id || ':' || NEW.product_id, 0));
  IF EXISTS (SELECT 1 FROM promotion_eligible_products p
             WHERE p.promotion_id = NEW.promotion_id AND p.product_id = NEW.product_id
               AND p.id <> NEW.id
               AND ((NEW.variant_id IS NULL) <> (p.variant_id IS NULL))) THEN
    RAISE EXCEPTION 'promotion % product %: cannot mix product-wide and per-volume eligibility',
      NEW.promotion_id, NEW.product_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pep_no_mixed_scope_trg BEFORE INSERT OR UPDATE ON promotion_eligible_products
  FOR EACH ROW EXECUTE FUNCTION pep_no_mixed_scope();

CREATE TABLE promotion_eligible_collections (
  promotion_id  BIGINT NOT NULL REFERENCES promotions(id)  ON DELETE CASCADE,
  collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  PRIMARY KEY (promotion_id, collection_id)
);
CREATE TABLE promotion_eligible_categories (
  promotion_id BIGINT NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  category_id  BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (promotion_id, category_id)
);
-- explicit exclusions (e.g. a collection is eligible except one perfume)
CREATE TABLE promotion_excluded_variants (
  promotion_id BIGINT NOT NULL REFERENCES promotions(id)       ON DELETE CASCADE,
  variant_id   BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  PRIMARY KEY (promotion_id, variant_id)
);
-- used only when gift_selection_rule = 'designated' (D02)
CREATE TABLE promotion_gift_variants (
  promotion_id BIGINT NOT NULL REFERENCES promotions(id)       ON DELETE CASCADE,
  variant_id   BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  sort         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (promotion_id, variant_id)
);

CREATE TABLE promo_codes (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code           CITEXT NOT NULL UNIQUE,
  discount_type  TEXT NOT NULL CHECK (discount_type IN ('percent','fixed')),
  value          INTEGER NOT NULL CHECK (value > 0),
  starts_at      TIMESTAMPTZ,
  ends_at        TIMESTAMPTZ,
  usage_limit    INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_user_limit INTEGER CHECK (per_user_limit IS NULL OR per_user_limit > 0),
  min_order_amd  amd,
  times_used     INTEGER NOT NULL DEFAULT 0 CHECK (times_used >= 0),
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (discount_type <> 'percent' OR value <= 100),
  CHECK (usage_limit IS NULL OR times_used <= usage_limit)   -- race guard
);

-- ---------------------------------------------------------------------
-- 6. Carts. Gift lines are NEVER stored; they are computed (§G).
-- ---------------------------------------------------------------------
CREATE TABLE carts (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       BIGINT REFERENCES users(id) ON DELETE CASCADE,
  guest_token   TEXT UNIQUE,
  promo_code_id BIGINT REFERENCES promo_codes(id) ON DELETE SET NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);
CREATE UNIQUE INDEX carts_one_per_user_uq ON carts (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE cart_items (
  id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cart_id             BIGINT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id          BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity            INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  gift_wrap_option_id BIGINT REFERENCES gift_wrap_options(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- correction #3: NULL gift-wrap must not allow duplicate lines
  CONSTRAINT cart_items_line_uq UNIQUE NULLS NOT DISTINCT (cart_id, variant_id, gift_wrap_option_id)
);
CREATE INDEX cart_items_variant_idx ON cart_items (variant_id);

-- correction #1: gift-card purchases in the cart, no product variant involved
CREATE TABLE cart_gift_card_items (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cart_id         BIGINT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  design_id       BIGINT NOT NULL REFERENCES gift_card_designs(id) ON DELETE RESTRICT,
  amount_amd      amd NOT NULL CHECK (amount_amd > 0),                    -- min/max/allowed: D16
  recipient_name  TEXT NOT NULL,
  recipient_email CITEXT NOT NULL,
  message         TEXT,
  send_at         DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cart_gift_card_items_cart_idx ON cart_gift_card_items (cart_id);

-- ---------------------------------------------------------------------
-- 7. Orders
-- ---------------------------------------------------------------------
CREATE SEQUENCE order_number_seq START 1;

CREATE TABLE orders (
  id                       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_number             TEXT NOT NULL UNIQUE
                           DEFAULT ('#' || lpad(nextval('order_number_seq')::text, 4, '0')),  -- Figma "#0001"
  checkout_idempotency_key UUID NOT NULL UNIQUE,      -- double-submit protection
  user_id                  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  email                    CITEXT NOT NULL,
  phone                    TEXT,
  locale                   locale_code NOT NULL,
  status                   TEXT NOT NULL DEFAULT 'pending_payment'
                           CHECK (status IN ('pending_payment','received','confirmed','shipped',
                                             'delivered','cancelled','refunded','needs_attention')),  -- D08
  payment_status           TEXT NOT NULL DEFAULT 'unpaid'
                           CHECK (payment_status IN ('unpaid','pending','paid','failed','refunded','partially_refunded')),
  payment_method           TEXT NOT NULL CHECK (payment_method IN ('cod','idram','card','gift_card_only')),
  delivery_method_id       BIGINT REFERENCES delivery_methods(id) ON DELETE RESTRICT,  -- NULL for digital-only orders
  delivery_address         JSONB,                      -- snapshot, never a live FK to addresses
  subtotal_amd             amd NOT NULL,
  promo_gift_discount_amd  amd NOT NULL DEFAULT 0,     -- sum of 100% gift-line discounts
  promo_code_discount_amd  amd NOT NULL DEFAULT 0,
  gift_wrap_amd            amd NOT NULL DEFAULT 0,
  delivery_amd             amd NOT NULL DEFAULT 0,
  gift_card_applied_amd    amd NOT NULL DEFAULT 0,
  total_amd                amd NOT NULL,               -- amount to collect from the payment method
  promo_code_id            BIGINT REFERENCES promo_codes(id) ON DELETE RESTRICT,
  promotion_id             BIGINT REFERENCES promotions(id)  ON DELETE RESTRICT,
  promotion_version        INTEGER,                    -- rules snapshot used for the calculation
  pricing_snapshot         JSONB NOT NULL,             -- full computeCart() output, for audit
  theme_at_purchase        TEXT NOT NULL CHECK (theme_at_purchase IN ('regular','christmas')),
  reservation_expires_at   TIMESTAMPTZ,                -- §N inventory hold TTL
  notes                    TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (total_amd = subtotal_amd - promo_gift_discount_amd - promo_code_discount_amd
                     + gift_wrap_amd + delivery_amd - gift_card_applied_amd)
);
CREATE INDEX orders_user_idx    ON orders (user_id, created_at DESC);
CREATE INDEX orders_status_idx  ON orders (status);
CREATE INDEX orders_hold_idx    ON orders (reservation_expires_at) WHERE status = 'pending_payment';

-- correction #1: one table, typed lines. Product lines need a variant; gift-card lines must not have one.
CREATE TABLE order_items (
  id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id              BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  item_type             TEXT NOT NULL CHECK (item_type IN ('product','gift_card')),
  variant_id            BIGINT REFERENCES product_variants(id) ON DELETE RESTRICT,
  name_snapshot         TEXT NOT NULL,                -- name in order locale at purchase time
  volume_ml             SMALLINT,
  quantity              INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price_amd        amd NOT NULL,                 -- original price (also for free gifts)
  discount_amd          amd NOT NULL DEFAULT 0,
  line_total_amd        amd NOT NULL,
  is_promo_gift         BOOLEAN NOT NULL DEFAULT false,
  promotion_id          BIGINT REFERENCES promotions(id) ON DELETE RESTRICT,
  promo_group_index     SMALLINT,
  gift_wrap_option_id   BIGINT REFERENCES gift_wrap_options(id) ON DELETE RESTRICT,
  gift_wrap_amd         amd NOT NULL DEFAULT 0,
  CHECK (line_total_amd = unit_price_amd * quantity - discount_amd),
  CHECK ( (item_type = 'product'   AND variant_id IS NOT NULL AND volume_ml IS NOT NULL)
       OR (item_type = 'gift_card' AND variant_id IS NULL AND volume_ml IS NULL
           AND is_promo_gift = false AND gift_wrap_option_id IS NULL AND quantity = 1) ),
  CHECK ( is_promo_gift = false
       OR (promotion_id IS NOT NULL AND promo_group_index IS NOT NULL
           AND discount_amd = unit_price_amd * quantity AND line_total_amd = 0) )
);
CREATE INDEX order_items_order_idx     ON order_items (order_id);
CREATE INDEX order_items_variant_idx   ON order_items (variant_id);
CREATE INDEX order_items_promo_gift_idx ON order_items (promotion_id) WHERE is_promo_gift;

-- details of a gift-card purchase line (1:1 with an order_items row of type gift_card)
CREATE TABLE order_gift_card_lines (
  order_item_id   BIGINT PRIMARY KEY REFERENCES order_items(id) ON DELETE RESTRICT,
  design_id       BIGINT NOT NULL REFERENCES gift_card_designs(id) ON DELETE RESTRICT,
  amount_amd      amd NOT NULL CHECK (amount_amd > 0),
  recipient_name  TEXT NOT NULL,
  recipient_email CITEXT NOT NULL,
  message         TEXT,
  send_at         DATE
);
-- enforce that the parent line really is a gift-card line
CREATE FUNCTION ogcl_parent_is_gift_card() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT item_type FROM order_items WHERE id = NEW.order_item_id) <> 'gift_card' THEN
    RAISE EXCEPTION 'order_item % is not a gift_card line', NEW.order_item_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ogcl_parent_trg BEFORE INSERT OR UPDATE ON order_gift_card_lines
  FOR EACH ROW EXECUTE FUNCTION ogcl_parent_is_gift_card();

CREATE TABLE order_status_history (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id      BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  source        TEXT NOT NULL CHECK (source IN ('customer','admin','payment_callback','job')),
  comment       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order_idx ON order_status_history (order_id);

-- ---------------------------------------------------------------------
-- 8. Inventory reservations & movements (correction #5)
-- ---------------------------------------------------------------------
CREATE TABLE inventory_reservations (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  variant_id  BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  is_promo_gift BOOLEAN NOT NULL,
  status      TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','committed','released')),
  expires_at  TIMESTAMPTZ,                   -- NULL = no TTL (e.g. COD awaiting confirmation)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (order_id, variant_id, is_promo_gift)
);
CREATE INDEX inventory_reservations_held_idx ON inventory_reservations (expires_at) WHERE status = 'held';

CREATE TABLE inventory_movements (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id    BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  delta_on_hand INTEGER NOT NULL,
  delta_reserved INTEGER NOT NULL,
  reason        TEXT NOT NULL CHECK (reason IN ('reserve','reserve_gift','release','release_gift',
                                                'commit','commit_gift','restock_return','manual_adjust','stock_count')),
  order_id      BIGINT REFERENCES orders(id) ON DELETE RESTRICT,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  comment       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_variant_idx ON inventory_movements (variant_id, created_at);

-- ---------------------------------------------------------------------
-- 9. Payments (correction #6: redacted storage only)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
  id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id            BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider            TEXT NOT NULL CHECK (provider IN ('cod','idram','card_gateway')),
  provider_payment_id TEXT,                         -- provider's transaction/order id
  amount_amd          amd NOT NULL,
  status              TEXT NOT NULL DEFAULT 'created'
                      CHECK (status IN ('created','pending','paid','failed','cancelled','refunded','partially_refunded')),
  card_brand          TEXT,                         -- only if the provider returns it
  card_last4          CHAR(4) CHECK (card_last4 ~ '^[0-9]{4}$'),
  failure_code        TEXT,
  failure_message     TEXT,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_id)            -- NULLs allowed (COD has none)
);
CREATE INDEX payments_order_idx ON payments (order_id);
-- at most one successful payment per order
CREATE UNIQUE INDEX payments_one_paid_per_order_uq ON payments (order_id) WHERE status = 'paid';

-- every inbound callback / return, deduplicated; payload is whitelisted + redacted before insert
CREATE TABLE payment_events (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider          TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,                  -- provider txn id + event type, or sha256 of canonical payload
  payment_id        BIGINT REFERENCES payments(id) ON DELETE RESTRICT,
  event_type        TEXT NOT NULL,
  signature_valid   BOOLEAN NOT NULL,
  payload_redacted  JSONB NOT NULL,                 -- allow-listed keys only; no PAN, CVV, expiry, secrets
  payload_sha256    TEXT NOT NULL,
  processing_result TEXT NOT NULL DEFAULT 'received'
                    CHECK (processing_result IN ('received','applied','duplicate','ignored_out_of_order','rejected')),
  received_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);
-- defensive check: refuse obvious card numbers / CVV keys in stored payloads
ALTER TABLE payment_events ADD CONSTRAINT payment_events_no_pan
  CHECK (payload_redacted::text !~ '[0-9]{13,19}'
     AND payload_redacted::text !~* '"(cvv|cvc|cvv2|pan|card_?number|expiry|exp_?date|password|secret)"');

CREATE TABLE payment_settings (                                           -- Figma A8
  provider      TEXT PRIMARY KEY CHECK (provider IN ('cod','idram','card_gateway')),
  is_enabled    BOOLEAN NOT NULL DEFAULT false,
  public_config JSONB NOT NULL DEFAULT '{}',        -- e.g. merchant id shown in A8; NEVER secrets
  updated_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 10. Gift cards (issued only after the purchasing order is paid)
-- ---------------------------------------------------------------------
CREATE TABLE gift_cards (
  id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_hash              TEXT NOT NULL UNIQUE,      -- sha256(code); full code only emailed to recipient
  code_last4             CHAR(4) NOT NULL,
  initial_amd            amd NOT NULL CHECK (initial_amd > 0),
  balance_amd            amd NOT NULL,
  design_id              BIGINT REFERENCES gift_card_designs(id) ON DELETE RESTRICT,
  purchase_order_item_id BIGINT UNIQUE REFERENCES order_gift_card_lines(order_item_id) ON DELETE RESTRICT,
                                                    -- UNIQUE = issuing is idempotent; NULL = issued manually by admin
  issued_by              BIGINT REFERENCES users(id) ON DELETE SET NULL,
  purchaser_user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  recipient_user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  recipient_name         TEXT,
  recipient_email        CITEXT,
  message                TEXT,
  send_at                DATE,
  sent_at                TIMESTAMPTZ,
  expires_at             TIMESTAMPTZ,                                       -- D16
  status                 TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void','expired')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (balance_amd <= initial_amd)
);
CREATE INDEX gift_cards_recipient_idx ON gift_cards (recipient_user_id);
CREATE INDEX gift_cards_due_idx ON gift_cards (send_at) WHERE sent_at IS NULL;

CREATE TABLE gift_card_transactions (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gift_card_id BIGINT NOT NULL REFERENCES gift_cards(id) ON DELETE RESTRICT,
  order_id     BIGINT REFERENCES orders(id) ON DELETE RESTRICT,
  delta_amd    INTEGER NOT NULL CHECK (delta_amd <> 0),
  reason       TEXT NOT NULL CHECK (reason IN ('issue','hold','capture','release','refund','manual_adjust','expire')),
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX gift_card_transactions_card_idx ON gift_card_transactions (gift_card_id);
-- a gift card can be held for a given order only once
CREATE UNIQUE INDEX gift_card_hold_once_uq ON gift_card_transactions (gift_card_id, order_id) WHERE reason = 'hold';

CREATE TABLE promo_code_redemptions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promo_code_id BIGINT NOT NULL REFERENCES promo_codes(id) ON DELETE RESTRICT,
  order_id      BIGINT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,  -- one code per order
  user_id       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  email         CITEXT NOT NULL,                     -- per-user limit also for guests
  status        TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','used','released')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX promo_code_redemptions_code_email_idx ON promo_code_redemptions (promo_code_id, email);

-- ---------------------------------------------------------------------
-- 11. Bookings (correction #2: materialised slots with counted capacity)
-- ---------------------------------------------------------------------
CREATE TABLE booking_services (                                           -- D13
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key                TEXT NOT NULL UNIQUE,
  duration_min       SMALLINT NOT NULL CHECK (duration_min > 0),
  default_capacity   SMALLINT NOT NULL CHECK (default_capacity >= 1),
  max_participants   SMALLINT NOT NULL DEFAULT 1 CHECK (max_participants >= 1),
  price_amd          amd,                         -- NULL = free; prepaid flow only if D13 says so
  lead_time_min      INTEGER NOT NULL DEFAULT 0,
  cancel_window_min  INTEGER,
  is_active          BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE booking_service_translations (
  booking_service_id BIGINT NOT NULL REFERENCES booking_services(id) ON DELETE CASCADE,
  locale locale_code NOT NULL,
  name   TEXT NOT NULL,
  description TEXT,
  PRIMARY KEY (booking_service_id, locale)
);
CREATE TABLE booking_availability_rules (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id   BIGINT NOT NULL REFERENCES booking_services(id) ON DELETE CASCADE,
  weekday      SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- ISO, 1 = Monday (Figma: Երկ first)
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  slot_minutes SMALLINT NOT NULL CHECK (slot_minutes > 0),
  capacity     SMALLINT CHECK (capacity >= 1),     -- NULL = service default
  valid_from   DATE,
  valid_to     DATE,
  CHECK (end_time > start_time)
);
CREATE TABLE booking_blackouts (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id BIGINT REFERENCES booking_services(id) ON DELETE CASCADE,   -- NULL = all services
  period     TSTZRANGE NOT NULL,
  reason     TEXT
);
CREATE INDEX booking_blackouts_period_idx ON booking_blackouts USING gist (period);

-- one row per bookable slot; generated from rules (idempotent upsert), locked on reservation
CREATE TABLE booking_slots (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id BIGINT NOT NULL REFERENCES booking_services(id) ON DELETE RESTRICT,
  starts_at  TIMESTAMPTZ NOT NULL,
  ends_at    TIMESTAMPTZ NOT NULL,
  capacity   SMALLINT NOT NULL CHECK (capacity >= 0),
  booked     SMALLINT NOT NULL DEFAULT 0 CHECK (booked >= 0),   -- participants in held+confirmed bookings
  is_blocked BOOLEAN NOT NULL DEFAULT false,
  CHECK (ends_at > starts_at),
  CONSTRAINT booking_slots_capacity_guard CHECK (booked <= capacity),  -- last-line overbooking guard
  UNIQUE (service_id, starts_at),
  -- slots of the same service never overlap (single-capacity semantics are carried by `capacity`)
  EXCLUDE USING gist (service_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
);
CREATE INDEX booking_slots_month_idx ON booking_slots (service_id, starts_at);

CREATE TABLE bookings (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref            TEXT NOT NULL UNIQUE,
  idempotency_key UUID NOT NULL UNIQUE,
  slot_id        BIGINT NOT NULL REFERENCES booking_slots(id) ON DELETE RESTRICT,
  user_id        BIGINT REFERENCES users(id) ON DELETE SET NULL,
  first_name     TEXT NOT NULL,
  last_name      TEXT NOT NULL,
  phone          TEXT NOT NULL,
  email          CITEXT NOT NULL,
  participants   SMALLINT NOT NULL CHECK (participants >= 1),
  notes          TEXT,
  status         TEXT NOT NULL DEFAULT 'confirmed'
                 CHECK (status IN ('held','confirmed','cancelled','completed','no_show','expired')),
  hold_expires_at TIMESTAMPTZ,                     -- only for prepaid services (D13)
  order_id       BIGINT REFERENCES orders(id) ON DELETE RESTRICT,           -- only if prepaid (D13)
  locale         locale_code NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'held' OR hold_expires_at IS NOT NULL)
);
CREATE INDEX bookings_slot_idx ON bookings (slot_id);
CREATE INDEX bookings_user_idx ON bookings (user_id);
CREATE INDEX bookings_held_idx ON bookings (hold_expires_at) WHERE status = 'held';

CREATE TABLE lab_requests (                                               -- D14
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  phone           TEXT NOT NULL,
  email           CITEXT NOT NULL,
  preferred_date  DATE,
  preferred_time  TIME,
  participants    SMALLINT NOT NULL DEFAULT 1 CHECK (participants >= 1),
  notes           TEXT,
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','scheduled','closed')),
  booking_id      BIGINT REFERENCES bookings(id) ON DELETE SET NULL,
  locale          locale_code NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 12. Scent passport                                                      -- D15
-- ---------------------------------------------------------------------
CREATE SEQUENCE passport_number_seq START 1;
CREATE TABLE scent_passports (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  passport_number  TEXT NOT NULL UNIQUE
                   DEFAULT ('№ ' || lpad(nextval('passport_number_seq')::text, 6, '0')),   -- Figma "№ 000000"
  photo_media_id   BIGINT REFERENCES media(id) ON DELETE SET NULL,
  scent_signature  TEXT,
  registered_at    DATE NOT NULL DEFAULT current_date,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE scent_passport_notes (
  passport_id BIGINT NOT NULL REFERENCES scent_passports(id) ON DELETE CASCADE,
  note_id     BIGINT NOT NULL REFERENCES notes(id) ON DELETE RESTRICT,
  PRIMARY KEY (passport_id, note_id)
);
CREATE TABLE custom_scents (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  passport_id BIGINT NOT NULL REFERENCES scent_passports(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  formula     JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE scent_passport_entries (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  passport_id     BIGINT NOT NULL REFERENCES scent_passports(id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN ('visit','purchase','custom_scent')),
  title           TEXT NOT NULL,
  order_id        BIGINT REFERENCES orders(id)        ON DELETE SET NULL,
  booking_id      BIGINT REFERENCES bookings(id)      ON DELETE SET NULL,
  custom_scent_id BIGINT REFERENCES custom_scents(id) ON DELETE SET NULL,
  occurred_at     DATE NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX scent_passport_entries_passport_idx ON scent_passport_entries (passport_id, occurred_at DESC);

-- ---------------------------------------------------------------------
-- 13. Settings, CMS, homepage, notifications, outbox, idempotency
-- ---------------------------------------------------------------------
CREATE TABLE site_settings (
  id                         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),   -- exactly one row
  store_name                 TEXT NOT NULL DEFAULT 'Architect of Perfumery',
  contact_email              CITEXT,
  currency                   CHAR(3) NOT NULL DEFAULT 'AMD' CHECK (currency = 'AMD'),
  default_locale             locale_code NOT NULL DEFAULT 'en',
  christmas_mode             BOOLEAN NOT NULL DEFAULT false,      -- THE global theme switch
  theme_version              INTEGER NOT NULL DEFAULT 1,           -- bumped on every toggle; clients poll it
  christmas_mode_changed_at  TIMESTAMPTZ,
  christmas_mode_changed_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  launch_mode                BOOLEAN NOT NULL DEFAULT false,      -- D01
  holiday_countdown_at       TIMESTAMPTZ,                          -- D27
  reservation_ttl_minutes    SMALLINT NOT NULL DEFAULT 30 CHECK (reservation_ttl_minutes BETWEEN 5 AND 1440), -- proposal, approval
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO site_settings (id) VALUES (1);

CREATE TABLE cms_pages (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE,
  template       TEXT NOT NULL CHECK (template IN ('policy','maison','architect','iaapf','arsenyan','scent_passport_info','laboratory_info')),
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  updated_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE cms_page_translations (
  page_id         BIGINT NOT NULL REFERENCES cms_pages(id) ON DELETE CASCADE,
  locale          locale_code NOT NULL,
  title           TEXT NOT NULL,
  body            JSONB NOT NULL,          -- structured blocks matching the Figma layout
  seo_title       TEXT,
  seo_description TEXT,
  PRIMARY KEY (page_id, locale)
);
CREATE TABLE homepage_sections (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  theme      TEXT NOT NULL CHECK (theme IN ('regular','christmas')),
  key        TEXT NOT NULL,              -- 'hero','intro',…,'holiday_offers','gift_wrapping'
  sort       INTEGER NOT NULL,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  config     JSONB NOT NULL DEFAULT '{}',
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (theme, key),
  UNIQUE (theme, sort) DEFERRABLE INITIALLY DEFERRED   -- allows reordering in one transaction
);
CREATE TABLE homepage_section_translations (
  section_id BIGINT NOT NULL REFERENCES homepage_sections(id) ON DELETE CASCADE,
  locale     locale_code NOT NULL,
  content    JSONB NOT NULL,
  PRIMARY KEY (section_id, locale)
);
CREATE TABLE notification_templates (
  id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key     TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email','in_app')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (key, channel)
);
CREATE TABLE notification_template_translations (
  template_id BIGINT NOT NULL REFERENCES notification_templates(id) ON DELETE CASCADE,
  locale  locale_code NOT NULL,
  subject TEXT,
  body    TEXT NOT NULL,
  PRIMARY KEY (template_id, locale)
);
CREATE TABLE notifications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  payload    JSONB NOT NULL DEFAULT '{}',
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE TABLE admin_notifications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type       TEXT NOT NULL,
  payload    JSONB NOT NULL DEFAULT '{}',
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- transactional outbox: rows are inserted in the SAME transaction as the business change
CREATE TABLE email_outbox (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dedupe_key   TEXT NOT NULL UNIQUE,          -- e.g. 'order_confirmation:123'; no duplicate emails
  to_email     CITEXT NOT NULL,
  template_key TEXT NOT NULL,
  locale       locale_code NOT NULL,
  payload      JSONB NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts     SMALLINT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_outbox_due_idx ON email_outbox (next_attempt_at) WHERE status IN ('pending','failed');

-- generic idempotency for unsafe POSTs that are retried by clients/networks
CREATE TABLE idempotency_keys (
  key           UUID PRIMARY KEY,
  scope         TEXT NOT NULL,                  -- 'checkout', 'booking', 'giftcard_purchase', …
  request_hash  TEXT NOT NULL,                  -- same key + different body → 409
  response_code SMALLINT,
  response_body JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 14. updated_at triggers
-- ---------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'updated_at'
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
                   t || '_updated_at', t);
  END LOOP;
END $$;
