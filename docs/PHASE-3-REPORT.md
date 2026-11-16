# Phase 3 report — implementation

## 1. What was built
- **Backend** (`backend/`, 95 source files): 19 modules (auth, catalog, cart, pricing with the Buy-N-get-M engine, checkout, payments, orders, inventory, promotions, promo codes, gift cards, bookings, lab, passports, account, wishlist, CMS, settings, admin). Each module has its own routes, services, repositories and validators. The backend also includes the OpenAPI docs, the worker jobs (outbox e-mail, stock-hold expiry, slots) and the payment integrations (cash on delivery, Idram, card-gateway adapter, development-only sandbox).
- **Changes in this phase**:
  - The homepage API resolves collections, featured products and gift wraps in a single response.
  - Bootstrap reports which payment methods are actually available.
  - A failed payment can be retried with another online method.
  - CMS code is split into repository, service and routes.
- **Database** (`database/`): migrations 0001–0003, reference seeds and generated Figma placeholder seeds (homepage desktop and mobile copy, section images, collection covers, wrap designs), plus the SQL verification and race tests.
- **Frontend** (`frontend/`, 165 files; the largest is 191 lines):
  - The storefront in both themes with the `/hy` locale: Home (12 sections, plus the 2 Christmas-only sections), Shop with filters and the filter drawer, Product page, Quick view, Search, Cart drawer and cart page, Checkout, Payment success and failure, Login / Register / Forgot / Reset, the CMS pages (Maison, Architect, IAAPF, Arsenyan, 6 policies), Laboratory with its request form, Booking (calendar → time → details → confirmation, `.ics`, cancel), Gift card, Scent passport and 404.
  - The account area, screens 70–82.
  - The admin, screens 90–B1: dashboard and analytics charts, orders (status changes, CSV export), products, collections, categories, inventory adjustments, customers, scent passports, gift cards, booking calendar (block / unblock) and management, lab requests, promo codes, **Buy-N-get-M campaigns with an eligible-perfume picker**, content, homepage ordering and visibility per theme, users and invitations, notifications, settings (**global Christmas Mode switch** — also in the admin top bar — and the business-rule proposals), payment settings and delivery settings.
- **Homepage pixel method**: each section is laid out on a fixed Figma canvas (1440 px on desktop, 390 px on mobile) using the Figma coordinates, then zoomed to fit the screen. The Christmas decor is rendered 1:1 from the Figma frames as image plates, with no redesign. Text, buttons and products stay live and come from the database.
- **Infrastructure**: frontend `Dockerfile` and nginx config (SPA, `/api` proxy, security headers), `.dockerignore`, README, and docs (decisions, API, errors, database / backup, deployment).

## 2. What was tested (and how)
| Check | Result |
|---|---|
| Promotion engine unit tests | **16 / 16 pass** |
| Syntax check of all 107 backend files (`node --check`) | pass |
| Migrations 0001–0003 + seeds applied **twice** to a fresh PostgreSQL 16 DB | pass (seeds are idempotent) |
| SQL constraint and race tests (concurrent orders, stock, slots, card-data guard) — from Phase 2 | pass |
| Full frontend bundle (esbuild, every import and export resolved) | pass, 0 warnings |
| Homepage render in a real browser (Playwright), Regular + Christmas, 1440 + 390 px, using data exported from the seeded DB | renders with no runtime errors; compared side by side with the Figma renders — layout, colours and decor match section by section |

## 3. Problems found and fixed in this phase
- The preview showed the API base URL doubled (`/api/v1/api/v1`); fixed in the preview build config.
- A Figma screenshot shows transparent areas as grey; the plates were cleaned so they show the real neighbouring background colours.
- Several Armenian strings did not match Figma (auth, payment results, booking, cart title, shop subtitle); they were corrected verbatim.
- The admin permission keys were aligned with the seeded permissions.

## 4. Not implemented or not yet verified — stated plainly
- **The backend has never run as a server**, and the **7 integration test files have not been run**. Package installs (`express`, `pg`, …) are blocked in this environment. This is the main open risk. Mandatory tests that therefore remain **unverified at runtime**: auth, cart, order creation, payment success and failure, stock changes, booking and cancellation, gift cards, 5+1 end-to-end, concurrent orders and duplicate requests over HTTP, and permissions. Their database-level guarantees are tested; the HTTP paths are not.
- **Only the homepage** was compared against Figma in a browser. The cart drawer and cart page, checkout, product, auth and booking pages were built from the Figma layer geometry but not screenshot-compared. Account, admin, CMS pages, gift card and the product page on mobile were built from the shared design system without a per-screen geometry pass.
- **Font**: at the client's request Handjet was replaced by Noto Sans Armenian / Noto Serif Armenian (the fonts named in the Figma Design System), bundled locally as woff files.
- **Wreath decoration** on the wine-coloured Christmas product cards (Figma 13 / 06) is not reproduced yet.
- The Christmas plates are 1× resolution (the Figma export limit here), so they may look soft on retina screens. They should be re-exported at 2× from Figma.
- No frontend unit tests or Playwright e2e specs have been written yet.
- The card-gateway adapter is blocked on D24; Idram is blocked on credentials and checksum verification.

## 5. Next steps
1. Enable npm registry access (or run on your machine): `npm install` in `backend/` and `frontend/`, then `npm test` (unit + integration) and `npm run build`. I will fix anything that fails.
2. Run the full stack with `docker compose`, then complete a browser pass of every screen in both themes and both widths against Figma.
3. Answer D01–D39 (`docs/decisions/OPEN-DECISIONS.md`), especially D24 (bank), D36 (font) and D37 (checkout e-mail).
4. Replace the placeholder content and images (`docs/design/CONTENT-REGISTER.md`), then turn on Launch mode.
