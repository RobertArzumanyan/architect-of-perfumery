# QA fix report — Architect of Perfumery

Date: 2026-12-01 · All changes are local, not deployed, not committed to git.

**Before anything else:** run `npm run migrate` in `backend/`. This applies migration 0009 (the cause of issues 4, 7 and 9) and the new migration 0010 (email verification).

## Summary

| Issue | Root cause | Changes made | Verification | Status |
|---|---|---|---|---|
| 1 Search reset / "All" | The search box kept its old text when the address changed. Clearing the box left the old search in the address, and "All" did not reset the page. | `Shop.jsx`: the box follows the address; clearing it removes the search; "All" resets the tag and the page. | Browser test: clearing shows the full catalog; "All", a new search after reset, an empty result and page reset all work. | Verified |
| 2 Wrong/repeated perfume images | Data problem. perfume-01 and the homepage hero both point to the one uploaded coffee mockup. Other products use placeholder seed images. Brand pages show a generic product preview because products have no brand link in the data. | New `backend/scripts/media-references.js`: lists every place an image is used and can remove one image from one product's gallery. Never deletes files; records an audit entry. | Tested on a copy of the database. Not applied to the real database (no access). | Open: needs approved images and a brand-to-collection mapping |
| 3 Key notes / "purchase scale" | Wrong Armenian labels for the note tiers. Empty note rows shown. Price slider maximum unreachable. Choices carried over when opening another perfume. | `Product.jsx`, `FilterPanel.jsx`, `hy.json` | Browser tests: notes per tier, no empty section, full price range reachable, volume and quantity reach cart and checkout, choices reset. | Verified |
| 4 Laboratory booking "could not be saved" | Migration 0009 has not run, so the legal tables and the `visit_price_amd` column do not exist. Booking and the service list failed with server errors. | `legal.service.js` and `bookings.service.js` keep working without 0009 and log a "run migrate" message. Production still blocks bookings until the terms are published. | Booking on a database copy without 0009: saved once as pending, confirmation shown. On a migrated database: double-click still saves one booking, it appears in Admin, and the email is delivered. | Verified |
| 5 Email verification and profile save at /ru/account/personal | Email verification did not exist. | Migration 0010 (`email_verifications` table). Verify and resend endpoints, email template in en/hy/ru, `/verify-email/:token` page, account notice with resend button, cleanup of old tokens. | New tests pass. Browser: register in Russian → email arrives → link verifies → reused or fake link refused → resend within a minute blocked → profile change at /ru/account/personal kept. | Verified (local mail catcher) |
| 6 Gift cards | The checkout total did not refresh after applying a code, so paying failed with "prices changed". | `OrderSummary.jsx` and `Checkout.jsx` refresh the total after applying or removing a code. | Tests for invalid, expired and empty cards, removal, double submission and cancel. Browser: total updates on apply, restores on removal, balance deducted once. | Verified |
| 7 "Contact us" does not load | Same cause as 4: the site's startup data failed, so the page waited forever. | `ContactPage.jsx` shows an error with a retry button; server side fixed as in 4. | Contact page loads from the footer in en, hy and ru, on desktop and mobile, with and without 0009. | Verified |
| 8 Russian in the website editor | The editor only allowed Armenian and English text and image descriptions; its preview only knew the Armenian routes. | `siteEditor.schema.js`, `catalog.js`, `SiteEditor.jsx`: RU added to the existing language switch, text fields and image descriptions; preview goes to /ru; unedited text falls back to the Russian dictionary, then English. | Browser: `nav.home` and the home headline edited in Russian, saved, reopened (both kept), published. /ru and /ru/shop show the new text; hy and en unchanged; untouched keys use the Russian dictionary. Same flow passes in the desktop app's test setup. | Verified |
| 9 No payment methods at /hy/checkout | Same cause as 4, and the checkout page swallowed the startup error. | `ThemeContext.jsx`, `Checkout.jsx`: error with retry. | Checkout lists payment methods without 0009 and after migrating. | Verified |

Note on issue 8: the desktop check ran the app's interface and network code in Chromium, not the real Electron program, which was not available in the test environment. A quick manual check in the real desktop app is recommended.

## Changed files by issue

- **1:** `frontend/src/pages/shop/Shop.jsx`
- **2:** `backend/scripts/media-references.js` (new)
- **3:** `frontend/src/pages/product/Product.jsx`, `frontend/src/pages/shop/FilterPanel.jsx`, `frontend/src/i18n/locales/hy.json`
- **4, 7, 9:**
  - `backend/src/modules/legal/legal.service.js`, `backend/src/modules/bookings/bookings.service.js`
  - `frontend/src/store/ThemeContext.jsx`, `frontend/src/pages/checkout/Checkout.jsx`, `frontend/src/pages/legal/ContactPage.jsx`
  - `backend/tests/integration/pending-migration.test.js` (new)
- **5:**
  - Migrations: `database/migrations/0010_email_verification.up.sql`, `database/migrations/0010_email_verification.down.sql` (new)
  - Backend: `backend/src/modules/auth/auth.service.js`, `auth.routes.js`, `auth.controller.js`, `session.service.js`, `backend/src/utils/errors.js`, `backend/src/jobs/worker.js`, `backend/src/locales/en.json`, `hy.json`, `ru.json`
  - Frontend: `frontend/src/services/endpoints.js`, `frontend/src/pages/auth/AuthPages.jsx`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/layouts/AccountLayout.jsx`, `frontend/src/i18n/locales/en.json`, `hy.json`, `ru.json`
  - Test: `backend/tests/integration/email-verification.test.js` (new)
- **6:** `frontend/src/components/cart/OrderSummary.jsx`, `backend/tests/integration/giftcards.test.js`
- **8:** `backend/src/modules/site-editor/siteEditor.schema.js`, `frontend/src/pages/admin/siteEditor/SiteEditor.jsx`, `frontend/src/pages/admin/siteEditor/catalog.js`, `backend/tests/integration/site-editor-ru.test.js` (new), `desktop/test/e2e.cjs`

## Commands and results

- `npm test` in `backend/`: 104/104 passed. With the Russian change undone, the new editor test fails as expected.
- `npm test` in `desktop/`: 13/13. Desktop end-to-end test (`node test/e2e.cjs`): 16/16.
- Browser suites, all passing:
  - issue walkthrough: 10/10
  - Russian editor flow: 8/8
  - storefront end-to-end: 21/21, also when booking from /hy/laboratory
  - payments 8/8, Christmas mode 11/11, website editor 32/32, legal 13/13
  - full-site crawl: no failed requests, no JavaScript errors
- `node scripts/migrate.js` on a fresh database: up, verify, down, verify, up, verify — all clean.
- `npm run lint` and `node --check` on all backend files: clean.
- Translation files (en/hy/ru) have the same keys; every CSS class referenced by components exists.
- **Not run:** `vite build` and `vitest` (frontend dependencies not installed in the test environment; built with esbuild instead). Run `npm run build` in `frontend/` once.

## Setup required

- `npm run migrate` in `backend/` (applies 0009 and 0010).
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` in `backend/.env` for real email. `SMTP_HOST` is currently empty, so verification emails would stay in the queue.
- Start the desktop app with `npm run dev` so it rebuilds and the RU option appears.
- **Issue 2:**
  1. `node scripts/media-references.js /uploads/2026-11/71000319-c3f9-413a-9160-f358f8fd2ce6.webp` — shows where the coffee image is used.
  2. Same command with `--detach-product perfume-01` — removes it from that product.
  3. Upload approved perfume images and replace the homepage hero in the Website Editor.

## Not confirmed from the screenshots

- **Your database:** no access. Issues 4, 7 and 9 were traced from `backend/.env` and the error they produce, and reproduced on a copy at the same migration state.
- **"Purchase scale":** interpreted as the price slider plus the volume and quantity choices. If a different control was meant, please name it.
- **Brand pages:** the brand-to-collection mapping must come from the business.
