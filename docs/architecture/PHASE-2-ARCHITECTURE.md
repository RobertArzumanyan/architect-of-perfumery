# Phase 2: Architecture, Revision 2. AOP (Architect of Perfumery)

Status: **Revision 2, for your review. Phase 3 is not started and no application code has been written.**
Companion files:
- `PHASE-1-FIGMA-ANALYSIS.md`: screen inventory
- `CONTENT-REGISTER.md`: 155 placeholder strings plus images, for approval or replacement
- `schema/SCHEMA-DRAFT.sql`: **the revised schema as executable DDL** (81 tables, 114 foreign keys), loaded into a clean PostgreSQL 16.15 for verification
- `schema/verification/constraint_tests.sql`: 18 invalid writes that the schema must reject (all rejected)
- `schema/verification/race_tests.sh`: 11 concurrency scenarios run with real parallel sessions (all passed); see P.1
- `diagrams/`: the critical flows from section Q, rendered as images

Legend used throughout this document:

| Tag | Meaning |
|---|---|
| **F** | Fully specified by Figma (layout, states and copy slots exist) |
| **B** | Requires backend implementation |
| **C** | Requires external service credentials |
| **Y** | Requires your business information or approval (decision IDs `Dxx` are listed in section K) |

---

## Revision 2: corrections made

| # | Your correction | What changed | Where |
|---|---|---|---|
| 1 | Gift-card orders without a product variant | `order_items` is now **typed** (`item_type = 'product' \| 'gift_card'`); `variant_id` is required for product lines and **forbidden** for gift-card lines (CHECK). Gift-card details live in the new `order_gift_card_lines` (1:1, trigger-checked). The cart gets `cart_gift_card_items`. The physical gift card is **issued only after payment**, idempotently (`gift_cards.purchase_order_item_id UNIQUE`). Gift-card-only orders need no delivery method. | C.7, Q.6 |
| 2 | Transaction-safe booking capacity > 1 | New **`booking_slots`** table: materialised slots with `capacity` and a `booked` counter. A booking is a **conditional atomic UPDATE** (`booked + n <= capacity`) in the same transaction as the booking insert, backed by `CHECK (booked <= capacity)`. The exclusion constraint now only prevents *overlapping slots*; it no longer enforces capacity. | C.9, M, Q.5, P.1 R2/R3 |
| 3 | Partial unique indexes for nullable variant IDs | `promotion_eligible_products`: two partial unique indexes (product-wide vs per-volume), a composite FK so the variant must belong to the product, and a trigger that forbids mixing both scopes. Same fix applied elsewhere: `cart_items` now uses `UNIQUE NULLS NOT DISTINCT` (nullable gift wrap); `payments` UNIQUE(provider, provider_payment_id); one open invitation per email; one default address. | C.5, C.6 |
| 4 | Deterministic 5+1 grouping and gift selection | Canonical unit ordering, group formation, candidate ordering per rule, tie-breakers, stock checks, paid-before-gift priority, `get_qty > 1`, caps and worked examples. All rule choices remain **D02/D03/D05 (your approval)**. | G |
| 5 | Inventory reservation and release | Complete hold → commit → release lifecycle for paid and gift units, per payment method, with TTL expiry, late-callback handling, admin cancellations, ordered locking and the movement ledger. | N, Q.4 |
| 6 | Safe payment response storage | Allow-list redaction, no PAN/CVV/expiry/secrets ever stored or logged, `payment_events` deduplication, a DB-level CHECK that rejects card-number-like data and card-data keys, log redaction, secret handling. | I.4 |
| 7 | FKs, deletion rules, transaction boundaries, concurrency | Every FK has an explicit ON DELETE rule (inventory in L). Never-delete financial records; archive/anonymise instead. Ten transaction boundaries with a global lock order, and a concurrency risk register. | L, M |
| 8 | Migration and rollback/recovery | Versioned up/down SQL migrations, checksum and advisory-lock runner, expand/contract, pre-deploy backups, PITR, restore drills, seed separation. | O |
| 9 | Integration tests | API-level suites for concurrent checkout, simultaneous bookings, duplicate/out-of-order payment callbacks, promotion recalculation, and more. **SQL-level prototypes of the critical races have already run and passed.** | P |
| 10 | Full scope kept | All 69 screens × 2 devices × 2 themes × 2 languages and every feature remain in scope. Nothing was removed. | A.3, J |

**New open decisions added by this revision** (all need your approval; none was decided for you): D29–D35 in K.1.

---

## 0. Decisions applied from your Phase 1 review

| # | Your decision | How it's applied |
|---|---|---|
| 1 | Buy 5 get 1, auto-added, admin-selected eligibility, backend-calculated | Section G. The Figma 13 "Gift Unlocked" banner is reused as the visual for 5+1 progress and unlock. The customer-choice 2+1 mechanic is **not** built. |
| 2 | English default, Armenian fully supported, Figma Armenian is the source text | Section F. A language selector is added to the header (proposal in F.5, shown to you as a mockup before merge). |
| 3 | No generated images; bottles are temporary | Bottles p1/p2/p3 are imported as-is and stored with `is_placeholder = true`. Admin shows a "Temporary image" badge. **No storefront copy calls them AOP products**, and the seed products keep their Figma placeholder names ("Perfume 01"…). |
| 4 | Preserve all text and flag placeholders | `CONTENT-REGISTER.md`; every seeded content row carries `is_placeholder`. |
| 5 | Exact Christmas design; toggle in admin in both themes; one global DB setting | Section E. The toggle sits in the desktop admin top bar (as designed in the Christmas admin) **and** in A7 Settings on desktop and mobile. The Regular A7 Settings screen already has an "Ամանորյա թեմա" (Christmas theme) field. |
| 6 | All 69 screens × desktop and mobile; nothing silently omitted | Section A.3 maps every screen to a route, popup or state. The design gaps I found are listed in K.2 and need your approval. |

Assumptions I made on the questions you left unanswered (each one can be changed):
- **Launch catalog**: seed the exact Figma placeholders (Perfume 01–09, Collection 01–03, prices `0`). You replace them through admin. Products flagged as placeholders are hidden from the live storefront once "Launch mode" is on (D01).
- **Payments**: build a provider interface with **Cash on delivery** working end-to-end. **Bank card** and **Idram** (both are in the Figma checkout and A8) get adapters wired to each provider's sandbox once you supply credentials (section I).

---

## A. React frontend architecture

### A.1 Stack

| Concern | Choice | Why |
|---|---|---|
| Build | Vite + React 18, JavaScript (no TypeScript) | fast builds; matches your spec |
| Routing | React Router 6 (data routers, lazy routes) | about 60 routes; code-split per area |
| Styling | Plain CSS with **CSS Modules** plus **CSS custom properties** for theme tokens | exact pixel control from Figma and no UI-kit defaults (spec §8) |
| i18n | i18next + react-i18next | namespaced JSON, plurals, Armenian locale support |
| Server state | TanStack Query | caching, refetch on focus (also used for the theme poll) |
| Forms | react-hook-form + zod (zod schemas shared with the backend) | identical validation messages on both sides, translated |
| Charts (admin 90/91) | hand-built SVG components | the Figma charts are simple bar and line charts; a chart library would fight the design |
| Dates | date-fns with the `hy` and `en` locales | booking calendar and order dates |

### A.2 Folder structure

```
client/
  index.html                       # server injects data-theme / lang at request time (see E.3)
  src/
    main.jsx
    app/
      App.jsx                      # providers: Query, I18n, Theme, Auth, Cart
      router.jsx                   # all routes, lazy-loaded per area
      providers/ThemeProvider.jsx  # reads bootstrap theme, polls, sets <html data-theme>
      providers/AuthProvider.jsx
      providers/CartProvider.jsx   # server-priced cart, see G
    api/                           # thin fetch wrappers, one file per resource
    i18n/
      index.js
      locales/en/{common,shop,product,cart,checkout,account,booking,lab,giftcard,policy,admin,validation,email}.json
      locales/hy/...               # source of truth = Figma Armenian text
    theme/
      tokens.regular.css           # colours/type/spacing from 00-Design-System (Regular)
      tokens.christmas.css         # Emerald/Wine/Gold/Ivory/Champagne from 00-Design-System (Christmas)
      assets.js                    # theme → asset map (logo-green/white vs logo-gold, bokeh bgs, garlands…)
      ThemeSlot.jsx                # <ThemeSlot christmas={<HolidayBar/>} />, renders per theme
    assets/figma/{regular,christmas,shared}/   # exported unchanged from Figma
    components/
      layout/   Header, MobileHeader, MobileMenu, Footer, HolidayBar, Garland, SnowTreeline, PageTitle(1-4/5)
      ui/       Button, Pill, Checkbox, Input, Select, QuantityStepper, RangeSlider, Badge, Drawer, Modal,
                Tabs, Pagination, Table, EmptyState, Skeleton, Toast, Icon (22 icons from Figma as SVG)
      product/  ProductCard (4 desktop + 2 mobile variants), Gallery, NotesList, Meter, ReviewCard
      promo/    GiftProgressBanner (from 13-Shop-Gift-Unlocked), FreeGiftLine
      booking/  MonthCalendar, SlotPicker, Legend
      admin/    AdminLayout, Sidebar, Topbar (with ChristmasModeToggle), KpiCard, BarChart, LineChart, DataTable, EditModal
    features/                      # one folder per domain: hooks + small domain components
      catalog/ cart/ checkout/ auth/ account/ booking/ lab/ giftcards/ passport/ wishlist/ cms/ admin/*
    pages/                         # one file per Figma screen (see A.3); pages compose features + components
    styles/ reset.css, typography.css, utilities.css
```

Rules:
- **One page component per Figma screen**, shared by both themes. The themes differ only through tokens, the asset map and `ThemeSlot` decorations (garlands, Holiday Bar, snow treeline, festive card backgrounds).
- Desktop and mobile are the **same component with responsive CSS**. Breakpoints: ≥1440 (Figma desktop), 1024–1439 (scaled desktop), 391–1023 (tablet; no Figma frame, so it's interpolated, see D20), ≤390 (Figma mobile).
- Figma components map 1:1 to React components: Header, Footer, Page Title 1–4/5, Product card 1–4 (desktop) / 1–2 (mobile), 22 icons, Holiday Bar.

### A.3 Screen → implementation map (all 69 × 2 devices × 2 themes)

| Figma | Route / mount | Tags |
|---|---|---|
| 00 Design System | `/__styleguide` (non-production only) for visual QA | F |
| 01 Home | `/` (sections driven by A4 Homepage management) | F B |
| 10 Maison de Parfum | `/maison-de-parfum` (CMS page) | F B Y (copy) |
| 11 Architect of Perfumery | `/architect-of-perfumery` (CMS page) | F B Y |
| 12 Shop All | `/shop` (+ `/shop/collection/:slug`, `/shop/category/:slug`) | F B |
| 13 Shop, Gift Unlocked | same route; `GiftProgressBanner` state when 5+1 is active | F B Y (banner copy D11) |
| 14 Perfume Laboratory | `/laboratory` (request form) | F B Y (D14) |
| 15/16/17 Booking calendar empty/busy/selected | `/booking` (states of one page) | F B Y (D13) |
| 18 Booking confirmation | `/booking/confirmation/:ref` (+ `.ics` "Add to calendar") | F B |
| 19 IAAPF, 20 Arsenyan | `/iaapf`, `/arsenyan` (CMS pages) | F B Y (photos and text) |
| 21 Scent Passport | `/scent-passport` (explainer and sample) | F B Y (D15) |
| 22 Gift Card | `/gift-cards` | F B Y (D16) |
| 30 Filter drawer | popup on `/shop` | F |
| 31 Quick view | popup on product cards | F B |
| 32 Search | popup from header search icon | F B |
| 33 Cart drawer | popup from header cart icon | F B |
| 40 Product | `/product/:slug` | F B Y (notes, reviews D17) |
| 41 Cart | `/cart` | F B |
| 42 Checkout | `/checkout` | F B C Y |
| 43 / 44 Payment success / failed | `/checkout/success/:orderRef`, `/checkout/failed/:orderRef` | F B C |
| 50/51/52 Login / Register / Forgot password | `/login`, `/register`, `/forgot-password` (+ `/reset-password/:token`, see K.2) | F B C (email) |
| 60–65 Policies | `/policies/{delivery,purchase,privacy,returns,terms,gift-card}` (CMS) | F B Y (legal text D18) |
| 70–82 Account | `/account`, `/account/{profile,orders,orders/:id,wishlist,scent-passport,gift-cards,bookings,addresses,notifications,settings,password}`; 82 = logout confirm modal | F B |
| 83 Account empty states | empty-state variants used by the account pages | F |
| 90–A9 Admin (20 screens) | `/admin/...` (one route each, see D) | F B |
| B0 Admin edit modal | shared `EditModal` used by every admin CRUD screen | F |
| B1 Admin states | shared empty/loading/error states | F |

---

## B. Node.js / Express backend architecture

### B.1 Stack
Node 22 LTS, Express 4, `pg` (node-postgres) with plain SQL (no ORM; queries live in repository files), zod validation, `argon2` (or `bcryptjs`) password hashing, cookie sessions stored in Postgres, `helmet`, CORS restricted to the client origin, `express-rate-limit`, `multer` plus `sharp` for image upload and resizing, `nodemailer` for email, `pino` logging, `node-cron` for scheduled jobs (gift-card send dates, booking reminders, campaign start/end), Jest + Supertest for API tests.

### B.2 Structure
```
server/
  src/
    app.js                   # express app, middleware order, error handler
    server.js                # boot, graceful shutdown
    config/env.js            # validated env (zod); fails fast if a variable is missing
    db/
      pool.js
      migrations/0001_init.sql … (numbered, forward-only, run by scripts/migrate.js)
      seeds/figma-placeholders.sql   # exact Figma placeholder content, is_placeholder = true
    middleware/ auth.js, requirePermission.js, validate.js, rateLimit.js, upload.js, locale.js, errorHandler.js
    modules/                 # one folder per domain: routes.js, controller.js, service.js, repo.js, schema.js
      auth/ users/ catalog/ collections/ categories/ inventory/ cart/ pricing/ promotions/
      orders/ checkout/ payments/ delivery/ giftcards/ promo-codes/ bookings/ lab-requests/
      scent-passports/ wishlist/ reviews/ cms/ homepage/ settings/ notifications/ analytics/ media/ audit/
    payments/providers/ cod.js, idram.js, card-<bank>.js     # common interface (section I)
    email/templates/{en,hy}/…                                 # transactional emails, both languages
    jobs/  giftcard-delivery.js, booking-reminders.js, campaign-scheduler.js, cart-cleanup.js
    utils/ money.js (integer AMD), errors.js, pagination.js, slug.js
  scripts/ migrate.js, seed.js, create-admin.js
  tests/
docker-compose.yml           # postgres:16, server, client (nginx) for local and production-like runs
```

Conventions:
- **Money is stored as integer AMD** (`price_amd INTEGER`). AMD has no minor unit in practice, so floats are never used.
- Every mutation runs in a transaction. Checkout uses `SELECT … FOR UPDATE` on inventory rows.
- Error shape: `{ error: { code, message_key, details } }`. `message_key` is translated by the client, so errors appear in EN or HY.
- Request validation with zod at the route level; the frontend reuses the same schemas.
- Every admin mutation writes to `audit_log`.

### B.3 Security
httpOnly + Secure + SameSite=Lax session cookie; CSRF token on state-changing requests; login rate-limit and lockout; password policy (D19); RBAC middleware (section H); upload type and size checks with images re-encoded through sharp; parameterised SQL only; secrets only in env; card data never touches our server (section I).

---

## C. PostgreSQL schema (revised)

The authoritative version is **`schema/SCHEMA-DRAFT.sql`**: executable DDL that was loaded into a clean PostgreSQL 16.15 (81 tables, 114 foreign keys, all CHECK, partial-unique and exclusion constraints). The tables below summarise it; the SQL is the source of truth. In Phase 3 it is split into numbered migrations (section O).

Global conventions: `BIGINT GENERATED ALWAYS AS IDENTITY` keys; money in the `amd` domain (`INTEGER >= 0`, AMD, no floats); locales in the `locale_code` domain (`'en' | 'hy'`); status columns are `TEXT + CHECK` (easier to evolve than PG enums); `created_at` and `updated_at` everywhere, maintained by one trigger; translatable content in `*_translations (parent_id, locale)` with that pair as the primary key. Extensions used: `citext`, `btree_gist` and `pg_trgm`.

### C.1 Entity-relationship overview (core commerce)

![Core ER diagram](diagrams/er-core.png)

```mermaid
erDiagram
  users ||--o{ addresses : has
  users ||--o| carts : owns
  users ||--o{ orders : places
  users ||--o| scent_passports : has
  products ||--|{ product_variants : "volumes"
  product_variants ||--|| inventory : "stock"
  carts ||--o{ cart_items : contains
  carts ||--o{ cart_gift_card_items : contains
  cart_items }o--|| product_variants : of
  orders ||--|{ order_items : contains
  order_items }o--o| product_variants : "product line"
  order_items ||--o| order_gift_card_lines : "gift-card line"
  order_gift_card_lines ||--o| gift_cards : "issues (after payment)"
  orders ||--o{ inventory_reservations : holds
  inventory_reservations }o--|| product_variants : of
  orders ||--o{ payments : "paid by"
  payments ||--o{ payment_events : receives
  gift_cards ||--o{ gift_card_transactions : ledger
  orders ||--o{ gift_card_transactions : "applies"
  promotions ||--o{ promotion_eligible_products : eligible
  promotions ||--o{ order_items : "free gift lines"
  booking_services ||--o{ booking_slots : offers
  booking_slots ||--o{ bookings : "capacity-counted"
```

### C.2 Identity and access
`users` (email CITEXT UNIQUE, `anonymized_at`, no hard delete) · `roles` (`is_system`) · `permissions` · `role_permissions` · `user_roles` (role ON DELETE RESTRICT) · `sessions` · `password_resets` (token **hash** only) · `admin_invitations` (partial unique: one open invite per email) · `addresses` (partial unique: one default per user) · `audit_log` (redacted diffs).

### C.3 Media
`media` (url UNIQUE, `source = figma|upload`, `figma_node_id` for traceability, `is_placeholder`). Product images reference media with ON DELETE RESTRICT, so an image that is in use can't vanish.

### C.4 Catalog
`products` (status draft/active/archived, filter attributes from Figma, `is_gift_suggestion` for the Christmas "For a gift" ribbon, `is_placeholder`) · `product_translations` (trigram index on name for search) · `product_variants` (UNIQUE(product_id, volume_ml), **UNIQUE(id, product_id)** as the target for composite FKs; product ON DELETE RESTRICT) · `inventory` (`on_hand`, `reserved`, **CHECK reserved ≤ on_hand**) · `product_images` · `product_categories` · `product_collections` · `product_notes` (top/heart/base) · `categories`, `collections`, `scent_families`, `notes` and their translations · `reviews` (D17) · `wishlist_items`.

### C.5 Promotions and promo codes (correction #3)
| Table | Key points |
|---|---|
| `promotions` | `buy_qty` 5, `get_qty` 1, `count_mode` (D03), `repeatable`, `max_free_per_order`, `gift_selection_rule` (D02), `out_of_stock_behaviour` (D05), `stack_with_promo_codes` (D04), `version` (bumped on any change and stored on orders). **Proposal D32**: an exclusion constraint so that only one enabled 5+1 campaign can be active at any instant. |
| `promotion_eligible_products` | `variant_id NULL` = every volume. **Partial unique indexes:** `(promotion_id, product_id) WHERE variant_id IS NULL` and `(promotion_id, product_id, variant_id) WHERE variant_id IS NOT NULL`. **Composite FK** `(variant_id, product_id) → product_variants(id, product_id)`, so a variant from a different product is rejected. **Trigger** (with an advisory lock against races) forbids mixing a product-wide row and per-volume rows for the same product. |
| `promotion_eligible_collections` / `_categories` | the "product groups" requirement; composite primary keys |
| `promotion_excluded_variants` | exclude specific volumes from an otherwise eligible group |
| `promotion_gift_variants` | used only if D02 = "designated gift products" |
| `promotion_translations` | EN/HY title, locked/unlocked banner text (D11), terms |
| `promo_codes` | `times_used` with **CHECK times_used ≤ usage_limit** (race guard); `promo_code_redemptions` (one code per order; hold → used → released) |

### C.6 Carts
`carts` (user **or** guest token; partial unique: one cart per user) · `cart_items` (**UNIQUE NULLS NOT DISTINCT (cart_id, variant_id, gift_wrap_option_id)**: a NULL gift wrap can no longer create duplicate lines) · **`cart_gift_card_items`** (new, no variant: design, amount, recipient, message, send date). **Free-gift lines are never stored in a cart**; they're computed on every read (section G).

### C.7 Orders (correction #1)
| Table | Key points |
|---|---|
| `orders` | `order_number` from a sequence (Figma format `#0001`); **`checkout_idempotency_key UUID UNIQUE`** (double-submit protection); status (D08 list; `pending_payment` and `needs_attention` are proposals); `payment_method` includes `gift_card_only`; `delivery_method_id` **nullable** for gift-card-only orders; address stored as a **snapshot**; all totals as columns plus **CHECK that the totals add up**; `promotion_version` and the full `pricing_snapshot` JSONB for audit; `reservation_expires_at`. |
| `order_items` | **typed lines**. CHECKs: product line ⇒ `variant_id` and `volume_ml` required; gift-card line ⇒ no variant, no volume, no gift wrap, not a promo gift, quantity 1; promo gift ⇒ `promotion_id` + `promo_group_index` required, `discount = unit_price × qty`, `line_total = 0`; `line_total = unit_price × qty − discount` always. |
| `order_gift_card_lines` | 1:1 with a gift-card `order_items` row (trigger rejects attachment to a product line): design, amount, recipient, message, send date |
| `order_status_history` | every transition, with its source (customer/admin/payment_callback/job) |

### C.8 Inventory, payments, gift cards
| Table | Key points |
|---|---|
| `inventory_reservations` | per order × variant × (paid or gift): `held → committed \| released`, `expires_at` (section N) |
| `inventory_movements` | append-only ledger: `delta_on_hand`, `delta_reserved`, reason (`reserve`, `reserve_gift`, `commit`, `commit_gift`, `release`, `release_gift`, `restock_return`, `manual_adjust`, `stock_count`) |
| `payments` | UNIQUE(provider, provider_payment_id); **partial unique: at most one `paid` payment per order**; only `card_brand` and `card_last4` (if the provider returns them), never card data |
| `payment_events` | UNIQUE(provider, provider_event_id) for callback dedupe; `payload_redacted` + `payload_sha256`; **CHECK rejects 13–19-digit numbers and card/secret keys** (section I.4) |
| `payment_settings` | toggles and **non-secret** config only (A8) |
| `gift_cards` | code stored as **SHA-256 hash** + last 4; `balance_amd` with CHECK ≤ initial; `purchase_order_item_id UNIQUE` (idempotent issue; NULL = manual admin issue) |
| `gift_card_transactions` | ledger (issue/hold/capture/release/refund/manual_adjust/expire); partial unique: one hold per card per order |

### C.9 Bookings, laboratory, scent passport (correction #2)
| Table | Key points |
|---|---|
| `booking_services` | duration, default capacity, max participants, price (D13), lead time, cancel window |
| `booking_availability_rules`, `booking_blackouts` | weekly rules (ISO weekday, Monday first like the Figma calendar) and closures |
| **`booking_slots`** | one row per bookable slot, generated from the rules by an idempotent upsert; `capacity`, **`booked`** (participants in held and confirmed bookings), `is_blocked`; **CHECK booked ≤ capacity**; UNIQUE(service_id, starts_at); exclusion constraint against **overlapping** slots of one service |
| `bookings` | `slot_id` FK, `participants`, `idempotency_key UNIQUE`, status (held only for prepaid services, D13), optional `order_id` |
| `lab_requests` (D14), `scent_passports` (number from a sequence, Figma format `№ 000000`; D15), `scent_passport_notes`, `scent_passport_entries`, `custom_scents` |

### C.10 Settings, content, messaging
`site_settings` (**single row enforced by CHECK id = 1**; `christmas_mode`, `theme_version`, who changed it and when, `launch_mode` D01, `holiday_countdown_at` D27, `reservation_ttl_minutes` D31) · `cms_pages` + translations · `homepage_sections` (per theme; UNIQUE(theme, sort) **DEFERRABLE**, so reordering works in one transaction) + translations · `notification_templates` + translations · `notifications` · `admin_notifications` · **`email_outbox`** (transactional outbox, `dedupe_key UNIQUE`, so no duplicate emails) · **`idempotency_keys`** (same key + different body → 409).

---

## D. API endpoints

Base `/api`. Public = no auth; Customer = logged-in session; Admin = permission noted in brackets.

**Bootstrap and settings**
- `GET /public/bootstrap` → `{ theme, locales, defaultLocale, activePromotion, deliveryMethods, giftWrapOptions, holidayCountdownAt }`
- `GET /public/theme` → `{ theme, version }` (cheap, cached; polled)

**Auth**: `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/accept-invite`

**Catalog (public)**: `GET /products` (query: q, collection, category, gender, family, intensity, notes, price_min, price_max, tag=new|bestseller|gift, sort, page) · `GET /products/:slug` · `GET /products/:slug/similar` · `GET /products/:slug/reviews` · `POST /products/:slug/reviews` (customer; D17) · `GET /collections` · `GET /collections/:slug` · `GET /categories` · `GET /filters` (facet counts) · `GET /search/suggest?q=`

**Cart (guest token or session)**: `GET /cart` (**server-priced, includes computed gift lines**) · `POST /cart/items` · `PATCH /cart/items/:id` · `DELETE /cart/items/:id` · `POST /cart/promo-code` · `DELETE /cart/promo-code` · `POST /cart/gift-card` · `DELETE /cart/gift-card` · `POST /cart/merge`

**Checkout and payments**: `POST /checkout/quote` (recalculates everything from DB) · `POST /checkout/orders` (creates the order, reserves stock, starts payment) · `GET /checkout/orders/:ref/status` · `POST /payments/:provider/callback` (provider webhook/return, signature verified) · `GET /payments/:provider/return`

**Wishlist**: `GET /wishlist` · `POST /wishlist/:productId` · `DELETE /wishlist/:productId`

**Account**: `GET|PATCH /account/profile` · `PATCH /account/password` · `GET|PATCH /account/settings` (locale, notification prefs) · `GET /account/orders` · `GET /account/orders/:ref` · `GET|POST|PATCH|DELETE /account/addresses[/:id]` · `GET /account/gift-cards` · `GET /account/bookings` · `POST /account/bookings/:ref/cancel` · `GET /account/scent-passport` · `PATCH /account/scent-passport` (photo upload) · `GET /account/notifications` · `POST /account/notifications/:id/read`

**Bookings and lab**: `GET /booking/services` · `GET /booking/availability?service=&month=YYYY-MM` · `GET /booking/slots?service=&date=` · `POST /bookings` · `GET /bookings/:ref` · `GET /bookings/:ref/ics` · `POST /lab-requests`

**Gift cards**: `GET /gift-cards/designs` · `POST /gift-cards/check-balance`

**Content**: `GET /pages/:slug` · `GET /homepage` (sections for the active theme) · `GET /policies/:slug`

**Admin** (all under `/admin`, each guarded by a permission from section H):
- 90 `GET /dashboard` [dashboard.view] · 91 `GET /analytics/sales?from&to&group=day|week|month`, `GET /analytics/by-collection` [analytics.view]
- 92 `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `POST /orders/:id/refund` (D07) [orders.manage]
- 93 `GET|POST /products`, `GET|PATCH|DELETE /products/:id`, `POST /products/:id/images`, `PATCH /products/:id/images/order`, `DELETE /products/:id/images/:imageId`, `GET|POST|PATCH /products/:id/variants` [products.manage]
- 94 `CRUD /collections` · 95 `CRUD /categories` [catalog.manage]
- 96 `GET /inventory`, `PATCH /inventory/:variantId` (adjust with reason), `GET /inventory/movements` [inventory.manage]
- 97 `GET /customers`, `GET /customers/:id`, `PATCH /customers/:id` (activate/deactivate) [customers.view / customers.manage]
- 98 `GET /scent-passports`, `GET|PATCH /scent-passports/:id`, `POST /scent-passports/:id/entries` [passports.manage]
- 99 `GET /gift-cards`, `POST /gift-cards` (manual issue), `PATCH /gift-cards/:id` (void/adjust) [giftcards.manage]
- A0 `GET /bookings/calendar?month=` · A1 `GET /bookings`, `PATCH /bookings/:id`, `CRUD /booking/availability-rules`, `CRUD /booking/blackouts`, `GET|PATCH /lab-requests[/:id]` [bookings.manage]
- A2 `CRUD /promo-codes` [promotions.manage] **plus Promotional Campaigns**: `GET|POST /promotions`, `GET|PATCH|DELETE /promotions/:id`, `PUT /promotions/:id/eligibility` (products, variants, collections, categories), `PUT /promotions/:id/gift-products`, `POST /promotions/:id/preview` (simulate a cart), `GET /promotions/:id/orders` (orders containing gift lines) [promotions.manage]
- A3 `CRUD /pages`, `POST /pages/:id/publish` [content.manage]
- A4 `GET /homepage?theme=`, `PATCH /homepage/sections/:id`, `PATCH /homepage/order`, `POST /homepage/publish` [content.manage]
- A5 `GET /users`, `POST /users/invite`, `PATCH /users/:id/roles`, `PATCH /users/:id/status`, `GET /roles`, `PATCH /roles/:id/permissions` [users.manage]
- A6 `GET /notifications`, `CRUD /notification-templates` [notifications.manage]
- A7 `GET|PATCH /settings` and **`PUT /settings/christmas-mode { enabled }`** [settings.manage or theme.toggle]
- A8 `GET|PATCH /settings/payments` [payments.manage] · A9 `GET|PATCH /settings/delivery`, `CRUD /gift-wrap-options` [delivery.manage]
- Media: `POST /media` (upload), `GET /media`, `DELETE /media/:id` [content.manage]
- `GET /translations/missing` (localization report) [content.manage]

**Additions in Revision 2**
- Cart gift cards: `POST /cart/gift-cards` · `PATCH /cart/gift-cards/:id` · `DELETE /cart/gift-cards/:id`. `POST /gift-cards/purchase` is removed; gift cards are bought through the normal cart and checkout, so every payment path is shared.
- Every unsafe POST that creates something (`/checkout/orders`, `/bookings`, `/lab-requests`, `/cart/gift-cards`) requires an `Idempotency-Key` header (UUID). A repeat with the same body returns the original response; a repeat with a different body returns `409 IDEMPOTENCY_MISMATCH`.
- `POST /checkout/orders` requires the `pricingHash` from the quote (G.8).
- Admin: `GET /admin/inventory/reservations` (held/committed/released per order) · `POST /admin/orders/:id/restock` (records `restock_return`) · `POST /admin/booking/slots/generate?from&to` · `PATCH /admin/booking/slots/:id` (block/unblock, capacity ≥ booked) · `GET /admin/integrity` (results of the nightly checks in O.4) · `POST /admin/promotions/:id/preview`.

---

## E. Theme-switching architecture

**Source of truth:** `site_settings.christmas_mode` (one row, one boolean, global). Nothing about the theme is stored per user, in localStorage, or in the build.

1. **Admin toggle.** On desktop it sits in the admin top bar on every admin screen (as designed in the Christmas desktop admin, and reproduced in the same position in the Regular admin). On desktop and mobile alike it's also in A7 Settings ("Ամանորյա թեմա"), which Figma draws in both themes. The mobile admin top bar has no toggle in Figma. Both call `PUT /api/admin/settings/christmas-mode`. That call writes the row, records who changed it and when in `audit_log`, bumps a `theme_version` and runs `NOTIFY theme_changed` so every server instance refreshes its in-memory cache.
2. **Server-side first paint (no flash).** Express serves the built SPA. On every HTML request it reads the cached setting and injects `<html data-theme="christmas|regular" lang="en|hy">` into `index.html`, so the first paint is already in the right theme.
3. **Already-open tabs.** `ThemeProvider` re-checks `GET /public/theme` on window focus, on route change and every 60 s. If the version changed, it swaps `data-theme` and the asset map in place without a reload. Cart and session state are untouched.
4. **Rendering.**
   - **Tokens:** `tokens.regular.css` and `tokens.christmas.css` define the same variable names (`--color-bg`, `--color-primary`, `--color-accent`, `--card-bg-a/b`, …) with values taken from the two 00-Design-System frames.
   - **Assets:** `theme/assets.js` maps logical names to files (for example `logo → logo-green.png | logo-gold.png`, `pageTitleBg → none | holiday-bokeh`).
   - **Decorations:** `<ThemeSlot christmas={…}>` renders Christmas-only Figma elements (Holiday Bar, garlands and bows under the header, snowy treeline above the footer, festive hero art, the snow and "For a gift" ribbon on cards, snowflakes in the admin sidebar).
   - **Homepage sections:** `homepage_sections` holds one ordered list per theme, so the Christmas homepage gets 06b Holiday Offers and 06c Gift Wrapping in the exact Figma order.
   - **Copy:** where Figma uses different wording per theme (for example the hero "Gift a scent this New Year"), the i18n key has a theme suffix (`home.hero.title` / `home.hero.title@christmas`), resolved by a `useT()` helper.
5. **Business logic is theme-independent.** Prices, stock, promotions, orders and accounts never read `christmas_mode`. The one exception needs your approval (D10): the Christmas gift-wrap designs and Christmas gift-card designs are only *offered* while Christmas Mode is on. Orders already placed keep whatever they recorded (`theme_at_purchase` is stored for reporting only).
6. **Persistence:** it's a database row, so it survives refresh, restart, logout and new devices. Test cases are in J (M9).

---

## F. English / Armenian localization architecture

1. **Default is English, always.** No `navigator.language` or geo detection. The resolution order is: URL prefix → saved preference (cookie `aop_locale`, plus the user's `preferred_locale` when logged in) → `en`.
2. **URLs:** English at `/…` and Armenian at `/hy/…`. Language is preserved across navigation and in shared links, and SEO gets `hreflang` alternates. Switching rewrites the current URL to its counterpart and saves the preference. The Account Settings "Language" field (80, "Հայերեն") updates the same preference.
3. **Two kinds of text:**
   - **UI strings** (labels, buttons, validation, system messages, emails) live in `client/src/i18n/locales/{hy,en}/*.json`. **The `hy` files are generated from the Figma text layers verbatim** (620 unique Armenian strings). Each key records its Figma node ID so it can be traced back. The `en` files are translations I prepare, meaning-preserving and with brand and product names untranslated. They're delivered to you as an `en–hy` review sheet for approval (D21).
   - **Content** (products, collections, CMS pages, homepage sections, promotions, gift-wrap and gift-card designs, notification templates) lives in `*_translations` tables. Admin edit forms have EN and HY tabs, and an item with a missing translation is flagged in admin (`GET /admin/translations/missing`).
4. **Typography and formatting:** `<html lang>` is set per locale; the font stacks include the Figma Armenian typeface. Armenian is left-to-right, so no RTL work is needed. Currency is formatted as `12 500 ֏` in both languages (Figma format). Dates use date-fns `hy` and `en` (the Figma calendar uses Armenian month and weekday abbreviations: Երկ, Երք…). Long Armenian words get `overflow-wrap` and hyphen-safe buttons, checked visually per screen.
5. **Language selector (new, not in Figma):** proposed for the desktop header's right-hand icon group, before the search icon, as a text toggle `EN · ՀՅ` in the header's existing nav type style and colour (no new visual language). On mobile it goes at the top of the mobile menu drawer (see K.2). I'll show you both as screenshots in both themes before merging (D22).
6. **Emails** are sent in the order or user locale.
7. **All four combinations** (Regular+EN, Regular+HY, Christmas+EN, Christmas+HY) are covered by visual regression snapshots per screen (M9).

---

## G. Buy 5 Get 1 promotion algorithm (revised: deterministic)

### G.1 Principles
1. **The server is the only calculator.** The client sends `variant_id + quantity` for paid lines only. Gift lines, prices, discounts and flags from the client are ignored. Attempts are logged.
2. **One pure function** `computeCart(paidLines, promotion, stockView, now)` serves `GET /cart`, `POST /checkout/quote` and order creation. At order creation it runs again **inside the order transaction, after the inventory rows are locked** (section M, T3), so the order is priced on exactly the stock and prices it reserves.
3. **Deterministic:** the same cart content gives the same result regardless of the order items were added, of request timing, or of which server instance answers. Every sort has a complete tie-breaker ending in `variant_id`.
4. **Paid demand before gifts:** a gift can never consume stock that a paid line in the same cart needs.
5. Nothing in this algorithm reads the theme. Christmas Mode doesn't change pricing.

### G.2 Inputs
- Paid lines `L = [(variant_id, product_id, qty, unit_price_amd)]`. Prices are loaded from the DB, never from the client.
- The active promotion `P`: `is_enabled AND starts_at ≤ now < ends_at` (server clock, stored in UTC; admin enters dates in Asia/Yerevan). If D32 is approved, at most one can match.
- Stock view: `available(v) = on_hand(v) − reserved(v)` (locked rows at order creation; a non-locking read for cart display).

### G.3 Step 1: eligibility
A variant `v` of product `p` is **eligible** iff `p.status = 'active'` and `v.is_active`, `v` is **not** in `promotion_excluded_variants`, and at least one of these holds: a `promotion_eligible_products` row for `(p, v)`, a product-wide row for `p`, `p` in an eligible collection, or `p` in an eligible category.

### G.4 Step 2: units and canonical order
- Expand each eligible paid line into `qty` individual **units** `(price, variant_id, product_id)`.
- If `count_mode = 'distinct_products'` (D03): keep **one unit per product**, namely the cheapest one (tie: lowest `variant_id`).
- Sort units by **`price DESC, variant_id ASC`**. This canonical order is what makes grouping independent of how the cart was built.

### G.5 Step 3: groups
- `groups = floor(|units| / buy_qty)`.
- If `repeatable = false`: `groups = min(groups, 1)`. If `max_free_per_order` is set: `groups = min(groups, max_free_per_order)`.
- Group `k` (1-based) = units at positions `(k−1)·buy_qty … k·buy_qty − 1` in canonical order. Leftover units form no group and only drive the progress banner (`next_gift_in = buy_qty − (|units| mod buy_qty)`).
- Sorting high-to-low before chunking means the most expensive units group together. With the "cheapest in group" rule that makes the first gift the most valuable. **Grouping direction is part of decision D02**; the alternative (ascending) is a one-line configuration change.

### G.6 Step 4: candidate list for each group
Each candidate list is ordered and de-duplicated by variant:

| `gift_selection_rule` (D02) | Candidates for group k | Order |
|---|---|---|
| `cheapest_in_group` | distinct variants among group k's units | `price ASC, variant_id ASC` |
| `cheapest_in_cart` | distinct variants among **all** eligible units | `price ASC, variant_id ASC` (same list for every group) |
| `designated` | `promotion_gift_variants` that are active | `sort ASC, variant_id ASC` |

If `out_of_stock_behaviour = 'substitute'` (D05), the list is extended with the remaining eligible variants in the cart (cheapest first), then for `designated` with the rest of the designated list. With `no_gift`, only the first candidate is considered.

### G.7 Step 5: stock-aware allocation
```
paidDemand[v] = Σ qty of paid lines with variant v
if any paidDemand[v] > available(v): paid line v is flagged INSUFFICIENT_STOCK
    → checkout is blocked until the customer fixes it; no gift for the cart is computed on unsatisfiable lines
giftAlloc = {}
for k in 1..groups:
    for i in 1..get_qty:
        chosen = first c in candidates(k) with available(c) − paidDemand[c] − giftAlloc[c] ≥ 1
        if chosen: giftAlloc[chosen] += 1; emit gift(k, i, chosen)
        else:      emit giftUnavailable(k, i)     # banner / notice; behaviour per D05
```
Each gift unit is emitted as `{variant, original_price = unit price, discount = price, line_total = 0, promotion_id, group_index = k}`. For display, gifts of the same variant are merged into one row ("Free gift × 2"). In `order_items` they are stored **one row per group**, so the record shows exactly which perfume was free for which group.

### G.8 Step 6: output and verification fields
```
{ paidLines, giftLines, giftUnavailable[], progress: { eligibleUnits, groups, nextGiftIn },
  totals: { subtotal, promoGiftDiscount, promoCodeDiscount, giftWrap, delivery, giftCardApplied, total },
  promotionId, promotionVersion, pricingHash }
```
`pricingHash` = SHA-256 of the canonical JSON. The checkout page sends back the `pricingHash` it showed the customer. If the in-transaction recalculation produces a different hash (price changed, promotion ended, stock taken, eligibility edited), **the order is not created**. The API returns `409 PRICING_CHANGED` with the new quote, and the customer confirms again. Nothing changes silently.

### G.9 Interaction rules (each one needs your decision)
- Promo codes (D04): if stacking is allowed, they apply only to the paid lines after gifts are determined; gift lines are always 0 and never discounted further.
- Gift-card purchase lines never count as eligible units and are never gifts (D30).
- Gift wrap on a free gift is charged or free per D10.

### G.10 Worked examples
Assume **A** (Perfume 01, 50 ml) = 30 000 ֏ (variant 1), **B** (Perfume 02, 50 ml) = 25 000 ֏ (variant 3), **C** (Perfume 01, 100 ml) = 45 000 ֏ (variant 2). All eligible, buy 5 get 1, repeatable, units mode, ample stock. (These prices are illustrative only; the real prices are yours.)

| Cart (paid) | Canonical units | Groups | `cheapest_in_group` gifts | `cheapest_in_cart` gifts |
|---|---|---|---|---|
| A×5 | A A A A A | 1 | A | A |
| C×2, A×2, B×1 | C C A A B | 1 | B | B |
| C×3, A×4, B×3 | C C C A A │ A A B B B | 2 | g1 = A, g2 = B | B, B |
| same as above, B out of stock after paid demand, `no_gift` | — | 2 | g1 = A, g2 = none (notice) | none, none |
| same, `substitute` | — | 2 | g1 = A, g2 = A | A, A |
| remove one A from the 10-unit cart | C C C A A │ A B B B | 1 | A | B |
| A×4 + 3 ineligible items | A A A A | 0 | — (banner: "1 more") | — |
| client posts `{variant: 2, qty: 1, isGift: true, price: 0}` | ignored; logged | — | — | — |

The same table becomes the unit test fixture set in M5.

### G.11 Admin "Promotional Campaigns"
Enable/disable; start/end dates; rules (buy and get quantities, repeatable, cap, count mode, gift rule, out-of-stock behaviour, stacking); eligibility by product, by volume, by collection or by category, plus exclusions; designated gift list; EN/HY banner and terms text; **"Preview" simulator** (enter a cart, see the computed result); list of orders containing gift lines, with gift units and the value given away. Every save bumps `promotions.version` and writes to `audit_log`.

### G.12 Visual
The banner from 13-Shop-Gift-Unlocked (icon, title, subtitle, button, styled for both themes) has two states. **Locked** shows progress ("n of 5"). **Unlocked** says the gift has been added, and its button opens the cart drawer instead of "Choose gift". Gift lines in the cart drawer, cart page and checkout use the existing line layout with a "Free gift" badge in the Figma badge style: original price struck through, "−100%", 0 ֏. All copy is D11. The "2+1 նվեր" card on the Christmas homepage remains D12.

---

## H. Admin roles and permissions

Figma A5 shows two roles: **Administrator** and **Editor**. Permissions are granular so roles can be adjusted in A5 without code changes.

| Permission | Administrator | Editor (proposed; **D23 needs approval**) |
|---|---|---|
| dashboard.view, analytics.view | ✓ | ✓ |
| orders.manage (status, refunds) | ✓ | — |
| products.manage, catalog.manage, inventory.manage | ✓ | ✓ |
| customers.view | ✓ | — |
| customers.manage | ✓ | — |
| passports.manage, bookings.manage | ✓ | ✓ |
| giftcards.manage | ✓ | — |
| promotions.manage (campaigns, promo codes) | ✓ | — |
| content.manage (pages, homepage, media, translations) | ✓ | ✓ |
| theme.toggle (Christmas Mode) | ✓ | ? |
| notifications.manage | ✓ | ✓ |
| settings.manage, payments.manage, delivery.manage | ✓ | — |
| users.manage (invite, roles) | ✓ | — |

The first Administrator is created by `npm run create-admin` (CLI, reads from env or a prompt). No default password is ever shipped. Every admin action is written to `audit_log`.

---

## I. Payment and delivery integration requirements

### I.1 What Figma specifies
Checkout (42) offers **Bank card**, **Idram** and **Cash on delivery (Վճարում ստանալիս)**, plus gift-card code, promo code, gift wrapping, delivery and total. A8 has per-method toggles and a **Merchant ID** field. Delivery is **Standard delivery** or **Store pickup**. A9 has a **delivery price** and a **free delivery from** threshold.

### I.2 Important conflict: card fields in Figma
The Figma checkout draws **card number / expiry / CVV inputs on our page**. Armenian bank acquirers (vPOS gateways) and Idram generally take card data on **their own hosted payment page** (redirect). Collecting card numbers on our own server would put the site in heavy PCI-DSS scope and is normally not allowed by the acquirer. Proposal (D24): keep the Figma card fields **only if your chosen bank offers embedded/hosted fields**; otherwise "Bank card" redirects to the bank's page and the card inputs are hidden. I'll confirm against your bank's documentation once you name it.

### I.3 Provider interface
```
createPayment(order, payment) → { redirectUrl | formPost | none }      # none = COD / gift_card_only
verifyCallback(rawRequest)     → { valid, providerEventId, providerPaymentId, outcome: paid|failed|cancelled|pending,
                                   amount, currency, safeFields }      # signature/checksum verified FIRST
refund(payment, amount)        → { ok, providerRefundId }               # only if supported; D07
```
Callback handling is idempotent and order-independent (diagram Q.3, tests P.2). Success → 43, failure or cancel → 44 ("try again" keeps the order while the hold is valid; otherwise it rebuilds the cart).

| Method | Tags | What I need from you |
|---|---|---|
| Cash on delivery | B Y | confirmation that COD is allowed for pickup and delivery; any COD fee or limit (D25) |
| Idram | B **C** Y | Idram merchant account: receiver account ID, secret key, sandbox access, callback URL whitelisting |
| Bank card | B **C** Y | which bank / gateway, merchant ID, API credentials, test environment, AMD support, embedded fields vs redirect (D24) |
| Fiscal receipts | Y | whether e-HDM receipt integration is required (D26; confirm with your accountant) |

### I.4 Safe payment data handling (correction #6)
**What is never stored or logged anywhere** (DB, logs, audit, error trackers, emails): full card number (PAN), CVV/CVC, expiry date, cardholder authentication data, provider passwords, API keys, signing secrets, raw signatures, raw unredacted callback bodies.

| Layer | Rule |
|---|---|
| Card entry | Card data is entered **only on the provider's hosted page or hosted fields** (D24). Our server never receives it. If the bank requires its own form, the Figma card inputs are hidden and "Bank card" redirects. |
| Callback intake | 1) Read the raw body into memory; 2) verify the signature/checksum against the secret from env; 3) map to a **per-provider allow-list** of fields (e.g. `provider_payment_id, status, amount, currency, card_brand, card_last4, error_code, error_message, timestamp`); 4) mask anything that still looks like a card number (keep the last 4); 5) store `payload_redacted` + `payload_sha256` of the raw body (for dedupe and forensics without content); 6) discard the raw body. |
| Database guard | `payment_events` CHECK constraint rejects any stored payload containing a 13–19-digit run or keys like `cvv`, `pan`, `card_number`, `expiry`, `password`, `secret` (verified: tests T09, T10). `payments` stores only `card_brand` and `card_last4` (CHECK `^[0-9]{4}$`). |
| Logs | pino `redact` paths for `req.body`, `req.headers.authorization`, `*.card*`, `*.cvv`, `*.password`, `*.secret`, `*.token`, `*.signature`; payment routes log metadata only (provider, order ref, outcome, latency). Request-body logging is disabled on `/api/payments/*`. |
| Secrets | Env only (`IDRAM_SECRET_KEY`, `CARD_GATEWAY_API_KEY`, …), validated at boot, never sent to the client, never in `payment_settings` (which holds toggles and public IDs only), never in the audit log (`diff` is redacted). Production secrets are kept in the host's secret store; rotating them requires no code change. |
| Access | Admin views show provider, status, amount, last4, timestamps and failure codes. There is no "raw payload" viewer. |
| Retention | `payment_events` are kept for the period your accountant specifies (D33), then purged by a job; `payments` are kept with the order. |
| Transport | HTTPS only; HSTS; callback endpoints reject non-POST requests and check the provider IP allow-list where the provider publishes one. |

### I.5 Delivery
Not specified in Figma, so needed from you: delivery zones (Yerevan only, or regions with different prices?), the standard delivery price and the free-delivery threshold, delivery times (for the "Delivery info" line on the product page), the pickup store address and hours, and whether courier tracking numbers are entered manually or through a courier API (D09). Without a courier API, the default is manual status updates in admin.

### I.6 Email (transactional)
Needed for: registration, password reset, order confirmation and status changes, booking confirmation and reminders, lab request receipt, gift-card delivery to the recipient on the send date, and admin invites. **Needs SMTP or a transactional email service plus a verified sender domain (C).**

---

## J. Implementation roadmap

Each milestone ends with a demo and its own test checklist. A milestone isn't "done" until its tests pass.

| # | Milestone | Contents | Exit criteria |
|---|---|---|---|
| **M0** | Environment and scaffolding | repo, Docker Compose (Postgres 16), Vite client, Express server, migration runner, CI scripts, `.env.example`, README skeleton | `docker compose up` → health check green; migration runner (O.1) runs `up/down/up` in CI; backup step scripted |
| **M1** | Design system and assets | export every Figma asset (both themes) unchanged; tokens for both themes; 22 icons; Button/Pill/Input/Checkbox/…; Header, Footer, Page Titles, Product cards (all variants); Holiday Bar, garlands, treeline; `/__styleguide` vs the 00 frames | side-by-side screenshot diff of 00-Design-System, both themes, desktop and mobile |
| **M2** | Theme and i18n core | `site_settings`, theme injection and poll, ThemeSlot; i18next; Figma HY string extraction; EN translation sheet; URL locale routing; language selector mockup | the 4 combinations render the shell; **you approve the EN sheet and selector (D21, D22)** |
| **M3** | Catalog and storefront content | DB catalog tables plus the Figma placeholder seed; 01 Home (both theme section lists), 10, 11, 12, 13, 19, 20, 21, 22 (display), 30, 31, 32, 40, 60–65; CMS read side | every listed screen matches Figma at 1440 and 390 in both themes |
| **M4** | Auth and account | 50–52, reset flow, sessions, 70–83 including addresses, wishlist, notifications, settings, password, logout | account E2E tests pass |
| **M5** | Cart, pricing, promotion | server cart, guest merge, `computeCart`, Buy 5 Get 1 with eligibility, banner states, 33 and 41, promo codes, gift cards as payment, gift wrap | G.10 fixtures + P.2 promotion-recalculation suite pass |
| **M6** | Checkout, payments, delivery | 42–44, COD end-to-end, Idram/card adapters in sandbox **(blocked on credentials)**, delivery methods, stock reservation, order emails | P.2 concurrent-checkout and payment-callback suites pass; payment data redaction verified (I.4) |
| **M7** | Booking, laboratory, scent passport, gift-card purchase | 14–18 flows, availability engine, `.ics`, reminders; passport data and account view (75); gift-card purchase and scheduled delivery (22, 76) | P.2 simultaneous-booking suite and gift-card suite pass; integrity checks (O.4) green |
| **M8** | Admin panel | 90–B1: dashboard and analytics, orders, products (images, variants), collections, categories, inventory, customers, passports, gift cards, bookings calendar and management, promo codes, **Promotional Campaigns**, content, homepage, users and roles, notifications, settings (**Christmas Mode**), payments, delivery; RBAC; audit log | every admin action tested per permission |
| **M9** | QA and hardening | full checklist from your spec §10; Playwright visual snapshots of 69 screens × 2 devices × 2 themes × 2 languages against Figma; accessibility pass; security review; performance | testing report |
| **M10** | Handover | README, install, start, admin setup, env docs, migrations, test report, list of remaining limitations and open content | — |

**Build environment note:** this workspace currently blocks package installs (npm can't reach the registry), so React, Express and the `pg` driver can't be installed here. PostgreSQL 16 itself is available. Before M0, either enable package installs in your network settings (it takes effect in a new chat), or let me build and run the project in a folder on your computer through the desktop app.

---

## K. Information and approvals needed from you

### K.1 Business rules and data (I won't invent these)
| ID | Topic | Question |
|---|---|---|
| D01 | Launch | Keep placeholder products visible until you replace them, or hide anything flagged `is_placeholder` once "Launch mode" is on? |
| D02 | 5+1 | Which perfume is auto-added as the gift: (a) a copy of the lowest-priced eligible item in the cart, (b) admin-designated gift product(s), (c) the lowest-priced item of each group of five? Which volume? |
| D03 | 5+1 | Count eligible **units** (2 × the same perfume = 2) or **distinct products**? |
| D04 | 5+1 | Can promo codes stack with 5+1? If so, are they applied to paid lines only? |
| D05 | 5+1 | If the gift perfume is out of stock: substitute the next eligible item, or show a notice and give no gift? |
| D06 | 5+1 | Returns: if paid items from a 5+1 order are returned, is the gift returned too, or is its price deducted from the refund? |
| D07 | Orders | Refund policy and who can issue refunds |
| D08 | Orders | Order statuses: Figma shows "Մուտքագրված" (Received) and "Առաքված" (Shipped). Confirm the full list (e.g. Received → Confirmed → Shipped → Delivered / Cancelled / Refunded) |
| D09 | Delivery | Zones, prices, free-delivery threshold, delivery times, pickup address and hours, courier |
| D10 | Christmas | Are the 4 Christmas gift-wrap designs selectable at checkout and priced? Is wrapping really free during Christmas (Holiday Bar text)? Are Christmas gift-card designs only for sale while Christmas Mode is on? |
| D11 | 5+1 copy | Final banner text EN/HY for the locked and unlocked states and the promotion terms |
| D12 | Christmas | The "2+1 նվեր" card in Holiday Offers conflicts with 5+1. Change its text to 5+1, link it to the campaign, or keep it as a separate offer? |
| D13 | Booking | Bookable services, opening hours, slot length, capacity, participants limit, lead time, cancellation window, and whether visits are paid or prepaid |
| D14 | Laboratory | Does a lab request create a booking automatically, or does staff confirm it manually? |
| D15 | Scent passport | Who creates passports (automatically on registration or first visit, or staff in admin)? How is the passport number assigned? |
| D16 | Gift cards | Allowed amounts (Figma shows 10/25/50/100k + "Other": min/max?), expiry, delivery (email to recipient on the send date?), can they buy gift cards, partial use |
| D17 | Reviews | Can customers write reviews (verified purchase only?) with moderation, or are reviews admin-entered? |
| D18 | Legal | Final texts for all 6 policies plus company details (legal name, tax ID, address) for the footer and receipts |
| D19 | Accounts | Password policy, email verification required?, guest checkout allowed? |
| D20 | Responsive | No tablet frames in Figma: OK to interpolate between the 390 and 1440 layouts? |
| D21 | Language | Approve the EN translation sheet (generated in M2) |
| D22 | Language | Approve the selector placement and style (mockups in M2) |
| D23 | Roles | Confirm the Editor permissions in H, and whether more roles are needed |
| D24 | Payments | Bank/gateway choice; embedded card fields vs redirect |
| D25 | Payments | COD rules (fees, limits, pickup) |
| D26 | Fiscal | e-HDM receipt integration required? |
| D27 | Countdown | Holiday Bar countdown target date/time (31 Dec 2026 23:59 Yerevan?) |
| D28 | Brand | Font files and licences for the Figma typefaces; the real AOP product photos (when ready) |
| D29 | Gift cards | Can one order mix gift cards and perfumes, or must gift cards be bought separately? (The schema supports both.) |
| D30 | Gift cards | Confirm: gift-card purchases don't count toward 5+1, can't use promo codes, and can't be paid with another gift card. (Proposal, not decided.) |
| D31 | Inventory | Stock is held only from order creation, not at add-to-cart (proposal). Hold time for unpaid card/Idram orders (proposal: 30 min)? After a failed payment, keep the hold for a retry or release immediately? |
| D32 | 5+1 | Allow only one enabled 5+1 campaign at a time (enforced by the DB, proposal), or several with a priority order? |
| D33 | Data retention | How long to keep payment events, anonymised customer data and audit logs (accountant / legal input); is account self-deletion offered? |
| D34 | Hosting and backups | Hosting provider, managed PostgreSQL or not, backup retention, acceptable data-loss window (RPO) and restore time (RTO) |
| D35 | Late payments | If payment succeeds after the hold expired and the stock was sold: automatic refund, manual refund, or fulfil when restocked? |

### K.2 Design gaps (screens or states Figma doesn't draw)
| Gap | Proposal |
|---|---|
| Mobile menu: the burger icon exists in the mobile header but no menu-open frame exists | build a drawer that reuses the 30 Filter-drawer styling with the desktop nav items, plus the language selector. Mockup for approval. |
| Language selector | F.5 |
| Reset-password page (after the email link) | reuse the 52 Forgot-Password layout with two password fields |
| Promotion admin screen "Promotional Campaigns" (required by your spec) | built in the existing admin layout (sidebar entry, DataTable and B0 Edit modal patterns), no new visual language. Mockup for approval. |
| Christmas Mode toggle in the Regular admin top bar | same control as the Christmas top bar, shown in its "off" state |
| Duplicate "02 Hero" in the Christmas desktop Home (`7:1053` vs `61:5073`) | use `61:5073` (the one your link points into) unless you say otherwise |

### K.3 Credentials (C)
Idram merchant credentials · bank acquiring credentials · SMTP or email service plus sender domain · production domain and hosting choice (for HTTPS, callback URLs and cookie settings).

---

## L. Foreign keys and deletion rules (correction #7)

Each of the 114 FKs in `SCHEMA-DRAFT.sql` declares its rule explicitly. The policy behind them:

| Class | Rule | Tables |
|---|---|---|
| **Financial and legal records: never deleted** | Everything that points *into* them is `ON DELETE RESTRICT`; they change state instead (cancelled, refunded, void, expired) | `orders`, `order_items`, `order_gift_card_lines`, `order_status_history`, `payments`, `payment_events`, `inventory_reservations`, `inventory_movements`, `gift_cards`, `gift_card_transactions`, `promo_code_redemptions`, `bookings` |
| **Catalog referenced by history: archived, not deleted** | `product_variants.product_id`, `order_items.variant_id`, reservations and movements → `RESTRICT`. Products use `status = 'archived'`, variants `is_active = false`. A variant can be hard-deleted only if it never appeared in an order (its cart lines then cascade). | `products`, `product_variants`, `promotions`, `promo_codes`, `delivery_methods`, `gift_wrap_options`, `gift_card_designs`, `booking_slots` |
| **Users: anonymised, not deleted** | Business records keep the row with `user_id ON DELETE SET NULL` (orders, bookings, reviews, lab requests, audit, gift-card purchaser/recipient). Personal-only data cascades (`addresses`, `sessions`, `carts`, `wishlist_items`, `notifications`, `scent_passports` → entries, notes, custom scents). The normal path is `anonymize(user)`: email → `deleted+<id>@invalid`, names and phone cleared, `anonymized_at` set. Retention: D33. |
| **Children that only make sense with their parent** | `ON DELETE CASCADE` | all `*_translations`, M:N joins (`product_categories`, `product_collections`, `product_notes`, `role_permissions`, promotion eligibility tables), `cart_items`, `cart_gift_card_items`, `booking_availability_rules` |
| **Optional references** | `ON DELETE SET NULL` | cover images, gift-wrap / design images, `updated_by` / `created_by` / `actor_user_id`, `lab_requests.booking_id`, passport entry → order/booking/custom scent |
| **In-use configuration** | `RESTRICT` | `user_roles.role_id` (can't drop a role that's still assigned), `product_images.media_id`, `product_notes.note_id`, `categories.parent_id` |
| **Snapshots instead of FKs** | No FK, by design | order delivery address (JSONB snapshot), order line product names (`name_snapshot`), `pricing_snapshot`. Editing an address or renaming a product never rewrites a past order. |

Admin "Delete" buttons in Figma (products, collections, categories, promo codes, users) map to **archive / deactivate** whenever the row is referenced, with the reason shown in the B0 modal; an unreferenced row is truly deleted.

---

## M. Transaction boundaries and concurrency (correction #7)

### M.1 Isolation and locking model
- Default isolation is **READ COMMITTED**. Correctness comes from three tools, not from a stricter isolation level: (1) **conditional atomic UPDATEs** (`… WHERE available ≥ n`, `booked + n ≤ capacity`, `balance ≥ x`, `times_used < limit`, `status IN (…)`), which PostgreSQL re-checks after waiting on a row lock; (2) **unique keys for idempotency** (`INSERT … ON CONFLICT DO NOTHING`); (3) **CHECK constraints** as a last line of defence (`reserved ≤ on_hand`, `booked ≤ capacity`, `times_used ≤ usage_limit`, `balance ≤ initial`).
- **Global lock order** inside any transaction that touches several of them: `promo_codes` → `gift_cards` (by id) → `inventory` (by `variant_id` ASC) → `booking_slots` (by id) → `orders` → `payments`. A consistent order rules out deadlocks; test R8 ran 20 opposite-order reservations with zero deadlocks.
- External calls (payment providers, email) are **never made inside a DB transaction**. Emails go through `email_outbox`, written in the same transaction as the business change and sent by a worker afterwards.
- Background jobs claim work with `FOR UPDATE SKIP LOCKED` (several workers never process the same row, verified in R9). Singleton schedulers take `pg_try_advisory_lock`.
- Every transaction has `statement_timeout` and `lock_timeout` set. A lock timeout returns `503 RETRY` to the client and is never retried automatically while holding other locks.

### M.2 Transaction boundaries
| # | Operation | One transaction containing | Locks / guards |
|---|---|---|---|
| T1 | Cart mutation | upsert `cart_items` / `cart_gift_card_items`; recompute (read-only) | cart row `FOR UPDATE` (serialises the same cart across tabs) |
| T2 | Cart merge on login | move guest lines into the user cart (sum quantities, cap 99), delete the guest cart | both carts `FOR UPDATE` in id order |
| T3 | **Create order** (checkout) | idempotency-key check → lock promo code → hold gift cards → lock and reserve inventory (paid + gifts, ascending variant) → recompute `computeCart` and compare `pricingHash` → insert order, items, gift-card lines, reservations, movements, redemption, status history, outbox → create a `payments` row (`created`) | all of M.1; on any failure the whole transaction rolls back (nothing partially reserved) |
| T4 | Start payment | *outside* the DB transaction: call the provider; then a short transaction stores `provider_payment_id` and sets the status to `pending` | conditional on `status = 'created'` |
| T5 | **Payment callback** | insert `payment_events` ON CONFLICT DO NOTHING → if new: conditional payment transition → order transition → commit reservations (or release on failure) → capture/release gift-card holds → promo redemption used/released → issue gift cards (idempotent) → status history → outbox | dedupe by unique key; conditional `WHERE status IN (…)`; out-of-order events can't downgrade |
| T6 | Hold expiry job | for each expired `held` reservation, `SKIP LOCKED`: release stock, release gift-card holds and promo redemption, cancel the order (`pending_payment → cancelled`), history | conditional on the order still being `pending_payment` (a payment that commits first wins) |
| T7 | Admin order status change | conditional transition; commit or release stock per section N; history; outbox | `orders` row `FOR UPDATE`; only allowed transitions (D08) |
| T8 | **Create booking** | idempotency key → ensure the slot row exists (upsert from rules) → conditional `booked += participants` → insert booking → outbox | slot row lock via the conditional UPDATE |
| T9 | Cancel booking | conditional status change → `booked −= participants` | same slot row |
| T10 | Theme toggle | update `site_settings` (bump `theme_version`) → `audit_log` → `NOTIFY theme_changed` (delivered on commit) | single row |
| T11 | Admin stock adjust | update `inventory` + movement | `CHECK reserved ≤ on_hand` stops setting stock below what is already reserved |
| T12 | Gift-card issue (after payment, also in T5) | insert `gift_cards` ON CONFLICT (purchase_order_item_id) DO NOTHING + ledger `issue` + outbox (recipient email on `send_at`) | unique key ⇒ issued exactly once |

### M.3 Concurrency risk register
| Risk | Mitigation | Verified |
|---|---|---|
| Overselling the last unit | conditional reserve + CHECK | R1 ✓ |
| A gift taking stock a paid line needs | paid demand first in G.7; same locked rows | unit test (M5) |
| Overbooking a slot (capacity > 1, groups) | conditional `booked + n ≤ capacity` + CHECK | R2, R3 ✓ |
| Duplicate payment callback | `payment_events` unique key | R4 ✓ |
| `failed` after `paid` (out of order) | conditional transitions only from non-final states | R5 ✓ |
| Gift-card double spend | conditional balance debit + CHECK + one hold per order | R6 ✓ |
| Promo code beyond its usage limit | conditional increment + CHECK | R7 ✓ |
| Deadlocks between multi-line checkouts | ascending `variant_id` lock order | R8 ✓ |
| Two job workers releasing the same hold | `SKIP LOCKED` | R9 ✓ |
| Double-clicked "Pay" | `checkout_idempotency_key UNIQUE` | R10 ✓ |
| Payment arrives just as the hold expires | T5 and T6 are conditional on the same order status; whichever commits first wins; the loser is a no-op. A late "paid" on a cancelled order → re-reserve if possible, else `needs_attention` + admin alert (D35) | P.2 |
| Price or promotion edited during checkout | `pricingHash` comparison inside T3 → 409 | P.4 |
| Two admins toggling Christmas Mode | last write wins, both audited; `theme_version` always increases | P.6 |
| Eligibility edit race (product-wide vs volume rows) | trigger with transaction advisory lock | T03 ✓ |
| Two tabs editing one cart | cart row lock in T1 | P.1 |
| Homepage section reorder | deferrable unique on (theme, sort) | P.6 |

---

## N. Inventory reservation and release (correction #5)

Definitions: `available = on_hand − reserved`. A **hold** raises `reserved`; a **commit** lowers `on_hand` and `reserved` together; a **release** lowers `reserved`. Every step writes an `inventory_movements` row; gift units use the `*_gift` reasons, so reports separate gifts from sales.

| Stage | Paid units | Promotional gift units |
|---|---|---|
| Adding to cart | **no hold** (proposal, D31): availability is shown live and re-checked at checkout | computed only, no hold |
| Order created (T3) | hold `qty`, reason `reserve` | hold 1 per gift, reason `reserve_gift`, separate reservation row (`is_promo_gift = true`) |
| Card / Idram order | hold with `expires_at = now + reservation_ttl_minutes` (default 30, D31) | same TTL |
| COD order | hold with **no TTL** until an admin confirms or cancels (D08, D25) | same |
| Gift-card-only order (total 0) | hold and commit in the same transaction | same |
| Payment `paid` (T5) | commit (`on_hand −= q`, `reserved −= q`) | commit, reason `commit_gift` |
| Payment `failed` / `cancelled` | release; the order stays `pending_payment` and can be retried while the hold is valid (proposal), then expires | release |
| Hold expired (T6) | release; order → `cancelled` | release |
| Late `paid` after release | try to re-reserve and commit atomically; if impossible → order `needs_attention`, admin alert, refund per D07/D35 | same; if only the gift is unavailable, D05 applies and the admin is alerted |
| COD order confirmed by admin (T7) | commit | commit |
| Order cancelled **before** commit | release | release |
| Order cancelled / returned **after** commit | **no automatic restock.** The admin records `restock_return` when goods physically come back (D06, D07) | same; whether the gift must be returned is D06 |
| Customer reduces quantity so the promotion no longer qualifies | before an order exists: recomputed, nothing held; after an order exists the order is immutable (changes = cancel and re-order) | — |
| Admin manual adjustment | `manual_adjust` / `stock_count`; can't go below `reserved` (CHECK) | n/a |

Reservation rows are unique per `(order, variant, is_promo_gift)`, so a retried T3 can't double-hold. The nightly integrity job verifies `inventory.reserved = Σ held reservations` per variant and alerts on any drift.

---

## O. Database migrations, rollback and recovery (correction #8)

### O.1 Migration mechanics
- Plain SQL files in `server/src/db/migrations/`: `NNNN_<name>.up.sql` and `NNNN_<name>.down.sql`. `0001` is the content of `SCHEMA-DRAFT.sql` once approved.
- Runner `scripts/migrate.js` (about 150 lines, no ORM):
  - takes `pg_advisory_lock(<constant>)`, so two deploys can never migrate at once;
  - keeps a `schema_migrations(version, name, checksum_sha256, applied_at, duration_ms, applied_by)` table;
  - **refuses to run if an already-applied file's checksum changed** (applied migrations are immutable; fixes go in a new migration);
  - runs each migration **in its own transaction**, so a failure leaves the DB on the previous version. Files beginning with `-- migrate:no-transaction` (only for `CREATE INDEX CONCURRENTLY`) run outside a transaction and must be idempotent (`IF NOT EXISTS`);
  - sets `lock_timeout = '5s'` so a migration never blocks production traffic indefinitely;
  - commands: `migrate up`, `migrate down --to <version>` (blocked in production unless `--force-production`), `migrate status`, `migrate verify` (checksums).
- **Seeds are separate from migrations.** Reference data (roles, permissions, delivery methods, the `site_settings` row) is seeded idempotently with `ON CONFLICT DO NOTHING`. The **Figma placeholder content** is a separate seed (`seed:placeholders`) that can be removed in one command; every row it creates has `is_placeholder = true`.

### O.2 Safe schema evolution (expand / contract)
Changes that would break the running app are done in steps across releases:
1. **Expand:** add a nullable column, table or index (`CONCURRENTLY`); the old code still works.
2. **Migrate:** backfill in batches (a job, not a long transaction); the app writes both shapes.
3. **Switch:** the app reads the new shape; add constraints (`NOT VALID` then `VALIDATE CONSTRAINT`, to avoid long locks).
4. **Contract:** drop the old column in a *later* release.

So the previous app version can always run against the current schema, which is what makes an **application rollback** safe without touching the database.

### O.3 Rollback policy
| Situation | Action |
|---|---|
| Migration fails during deploy | its transaction rolls back automatically; the deploy aborts; the old app keeps running on the unchanged schema |
| Bug found after deploy, migration was additive | roll back the **application** only (the schema is backward-compatible per O.2) |
| Additive migration must be undone | run its `.down.sql` (tested in CI) |
| Destructive change already applied (data dropped or transformed) | **no down migration in production.** Restore per O.4 or write a forward fix. Destructive steps are only allowed in the contract phase, after a verified backup. |

CI runs every migration `up → down → up` on an empty database **and** on a database loaded with the placeholder seed plus synthetic orders, and fails on any error or schema diff.

### O.4 Backup and recovery
- **Before every production migration:** `pg_dump -Fc` to off-host storage, then `pg_restore --list` to verify it. The deploy aborts if the backup fails.
- **Continuous:** daily base backup plus WAL archiving for **point-in-time recovery** (with managed PostgreSQL this is a provider setting). The retention period, RPO (data-loss window) and RTO (time to restore) depend on your hosting choice and budget (D34).
- **Restore drill:** restore the latest backup into a staging database each quarter; run `migrate verify` and the integrity checks (`reserved` vs reservations, gift-card balance vs ledger, order totals). Record the result in the runbook.
- **Integrity checks** (nightly job, alert on failure): inventory reserved = Σ held reservations; gift-card balance = initial + Σ ledger; every paid order has exactly one `paid` payment; every gift-card purchase line on a paid order has an issued card.
- The runbook in the README covers: restore to a point in time, re-run the integrity checks, replay `email_outbox`, reconcile payments against the provider's dashboard.

---

## P. Integration test plan (correction #9)

### P.1 Already run: SQL-level race prototypes (this revision)
Run with `schema/verification/race_tests.sh` against PostgreSQL 16.15. N separate sessions fire at the same instant (`pg_sleep_until`). A **negative control** (naive read-then-write) oversold 1 unit 20 times, which confirms the harness really produces races.

| ID | Scenario | Result |
|---|---|---|
| R1 | 20 checkouts, last unit | 1 reservation, `reserved = 1` ✓ |
| R2 | 10 single bookings, capacity 3 | 3 bookings; Σ participants = `booked` ✓ |
| R3 | 10 two-person bookings, capacity 3 | 1 booking ✓ |
| R4 | same callback × 10 concurrently | 1 event, 1 transition, 1 email ✓ |
| R5 | `failed` arriving after `paid` | stays `paid` ✓ |
| R6 | gift card 10 000, 10 holds of 6 000 | 1 hold; balance = ledger ✓ |
| R7 | promo code limit 3, 10 uses | 3 ✓ |
| R8 | 20 multi-line orders, opposite input order | 20 succeed, 0 deadlocks ✓ |
| R9 | 5 workers release 50 expired holds | 50 released once each, `reserved = 0` ✓ |
| R10 | checkout submitted 10× with one key | 1 order ✓ |
| R11 | valid gift-card line + valid free-gift line | accepted ✓ |
| T01–T18 | invalid writes (duplicate eligibility, variant of the wrong product, NULL-wrap duplicate cart line, gift-card line with variant, non-free gift line, card number / CVV in a payload, overlapping campaign, overlapping slot, reserve > on hand, second settings row, two paid payments, wrong totals, deleting an ordered product, promo over limit) | all rejected ✓ |

### P.2 Phase 3 API-level integration suites
Jest + Supertest against a real PostgreSQL (Docker); each suite starts from `migrate up` plus fixtures; concurrency through `Promise.all` over separate HTTP clients and separate DB pool connections. All run in CI.

**Concurrent checkout (`checkout.concurrency.test.js`)**
1. 25 customers check out the last unit → exactly 1 order, 24 × `409 OUT_OF_STOCK`, `reserved = 1`.
2. Last unit: customer X buys it as a paid line while customer Y's cart would receive it as a gift → X's order succeeds; Y gets a substitute or no gift per D05; no oversell.
3. Same customer, two tabs, same idempotency key → 1 order; different keys → 2 orders, stock respected.
4. Checkout using the same gift card from two carts at once → only one hold; the other gets `409 GIFT_CARD_BALANCE`.
5. Promo code at its last use from 10 carts → exactly 1 success.
6. Hold expiry vs payment success racing on the same order → exactly one outcome; stock consistent.
7. Payment arrives after the hold expired and stock was resold → `needs_attention`, admin notified, no oversell.

**Simultaneous bookings (`booking.concurrency.test.js`)**
1. Capacity 3, 10 concurrent single bookings → 3.
2. Mixed party sizes (1, 2, 3) racing → Σ participants ≤ capacity, and no smaller party is wrongly rejected when it would have fit.
3. Cancel and book racing on a full slot → final `booked` = Σ active bookings.
4. Admin blocks a slot while customers book → no new bookings after the block commits.
5. Same booking submitted twice with one idempotency key → 1 booking.
6. Slot generation run concurrently by two workers → no duplicate slots (unique key).

**Payment callbacks (`payments.callbacks.test.js`)**, per provider adapter, with recorded sandbox payloads
1. Duplicate callback × 10 concurrently → one transition, one email, one gift-card issue.
2. Out-of-order `failed` after `paid` → stays paid. `pending` after `paid` → ignored.
3. Invalid signature → `400`, stored as `rejected`, no state change.
4. Amount or currency mismatch → `rejected`, order `needs_attention`.
5. Callback for an unknown order → `404`, stored, alerted.
6. Payload containing card-like data → redacted before storage (and the DB CHECK would reject it if redaction failed).
7. Browser return URL arriving before the server callback → shows "processing", polls status, final state correct.

**Promotion recalculation (`promotion.test.js`)**: the G.10 table as fixtures, plus:
1. Quantity changes crossing the 5 / 10 thresholds up and down → gifts added and removed.
2. Removing the line that the gift copies → the gift moves to the next candidate deterministically.
3. Admin disables the campaign between quote and order → `409 PRICING_CHANGED`; new quote without the gift.
4. Admin edits eligibility or prices during checkout → 409; the order is never created with stale pricing.
5. Campaign `ends_at` passes between cart and order → 409.
6. Tampered requests (gift flags, prices, negative quantities, foreign variant IDs) → ignored or 400; totals unchanged.
7. The same cart built in 20 random insertion orders → identical output and `pricingHash`.
8. Saved order: gift lines have `is_promo_gift`, `promotion_id`, `promo_group_index`, original price and a 100% discount; `orders.promo_gift_discount_amd` = Σ of them.
9. `max_free_per_order`, `repeatable = false`, `count_mode = distinct_products`, `get_qty = 2`, exclusions, collection and category eligibility.

**Other suites:** gift-card purchase → paid → issued exactly once → emailed on `send_at` → redeemed partially; theme toggle (persists across restart, applied to new sessions, open tabs pick it up within 60 s, two admins concurrently); i18n (EN default with no cookie, browser `Accept-Language: hy` still gives EN, preference persists across navigation, logout and devices for logged-in users); RBAC (every admin endpoint × role); migrations (`up/down/up`, checksum tamper detection).

**End-to-end and visual (Playwright, M9):** 69 screens × desktop/mobile × Regular/Christmas × EN/HY = **552 snapshots**, compared against Figma exports; checkout, booking and admin flows end-to-end.

---

## Q. Critical business-flow diagrams

Rendered images are in `diagrams/*.png`; editable Mermaid sources are in `diagrams/src/*.mmd`. Every diagram was rendered successfully with Mermaid CLI.

| # | Flow | File |
|---|---|---|
| Q.0 | Core ER model | ![](diagrams/er-core.png) |
| Q.1 | Checkout: quote → locked order transaction → payment | ![](diagrams/q1-checkout.png) |
| Q.2 | Order and payment state machine (statuses = D08) | ![](diagrams/q2-order-states.png) |
| Q.3 | Payment callback: verify → redact → dedupe → conditional transitions | ![](diagrams/q3-payment-callback.png) |
| Q.4 | Inventory hold / commit / release (paid and gift units) | ![](diagrams/q4-inventory.png) |
| Q.5 | Booking with transaction-safe slot capacity | ![](diagrams/q5-booking.png) |
| Q.6 | Gift-card purchase → idempotent issue → scheduled delivery → redemption | ![](diagrams/q6-giftcard.png) |
| Q.7 | Buy 5 Get 1 deterministic computation | ![](diagrams/q7-promotion.png) |
| Q.8 | Global Christmas Mode toggle → all visitors | ![](diagrams/q8-theme.png) |

---

## Feature matrix (all four tags at a glance)

| Feature | F | B | C | Y |
|---|:-:|:-:|:-:|:-:|
| Theme switch (global, DB, admin toggle in both themes) | ✓ | ✓ | | |
| EN/HY localization, EN default | ✓ (HY source) | ✓ | | ✓ D21 D22 |
| Home and brand pages (01, 10, 11, 19, 20) | ✓ | ✓ CMS | | ✓ copy, photos |
| Catalog, filters, sort, search, quick view (12, 30–32) | ✓ | ✓ | | ✓ real products |
| Product page (40) | ✓ | ✓ | | ✓ notes, reviews D17 |
| Wishlist (74) | ✓ | ✓ | | |
| Cart / cart drawer (33, 41) | ✓ | ✓ | | |
| Buy 5 Get 1 | partial (banner) | ✓ | | ✓ D02–D06, D11, D12 |
| Promo codes (A2) | ✓ | ✓ | | ✓ rules per code |
| Checkout, payment result (42–44) | ✓ | ✓ | ✓ | ✓ D24–D26 |
| Delivery / pickup (A9) | ✓ | ✓ | | ✓ D09 |
| Gift wrapping (regular and Christmas) | ✓ | ✓ | | ✓ D10 |
| Auth (50–52) | ✓ | ✓ | ✓ email | ✓ D19 |
| Account area (70–83) | ✓ | ✓ | | |
| Booking calendar and confirmation (15–18, 77, A0, A1) | ✓ | ✓ | ✓ email | ✓ D13 |
| Perfume laboratory requests (14) | ✓ | ✓ | ✓ email | ✓ D14 |
| Scent passport (21, 75, 98) | ✓ | ✓ | | ✓ D15 |
| Gift cards purchase, redeem, admin (22, 76, 99) | ✓ | ✓ | ✓ email | ✓ D16 |
| Policies (60–65) | ✓ | ✓ CMS | | ✓ D18 |
| Notifications, customer and admin (79, A6) | ✓ | ✓ | ✓ email | |
| Admin dashboard and analytics (90, 91) | ✓ | ✓ | | |
| Admin catalog, inventory, customers (92–97) | ✓ | ✓ | | |
| Admin CMS and homepage (A3, A4) | ✓ | ✓ | | |
| Users and roles (A5) | ✓ | ✓ | ✓ email invites | ✓ D23 |
| Settings, payment and delivery settings (A7–A9) | ✓ | ✓ | ✓ | ✓ |
| Promotional Campaigns admin | — (gap) | ✓ | | ✓ mockup approval |
| Mobile menu, language selector, reset-password page | — (gaps) | | | ✓ mockups |
