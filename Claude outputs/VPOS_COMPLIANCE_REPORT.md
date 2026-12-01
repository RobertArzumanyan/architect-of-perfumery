# IDBank / Idram VPOS compliance report — Architect of Perfumery

Date: 26 November 2026 · Scope: the whole website (storefront, checkout, booking, admin panel, payment system, deployment configuration).

## Final readiness assessment

**The website is NOT yet compliant and NOT ready for the bank's merchant review.** The software requirements are implemented and tested. These items are still open:

1. **Business information.** The six legal policies are written as drafts in Armenian, Russian and English. They cannot be published until the business details and conditions listed in §7 are entered and approved. A lawyer must also review them.
2. **Real catalogue.** All 9 products on the site are demo placeholders: 0 ֏ prices, "temporary" text, and photos showing other brands' bottles (for example Giorgio Armani "Sì"). The bank checks the product descriptions and prices. It also forbids selling copies of branded goods without disclosure. These must be replaced with the real catalogue.
3. **Card payments.** The IDBank card integration is not implemented. It needs IDBank's official API documentation and merchant credentials. Card payments and card logos therefore stay hidden on the live site.
4. **Payment logos.** The official logos must be supplied by the banks and payment systems and uploaded.
5. **Frontend production build.** The real `npm run build` (Vite) could not be run in this environment. A minified esbuild bundle of the same code built with 0 errors and 0 warnings, but Vite itself has not been run. Run `cd frontend && npm run build` before deploying.

Real payment processing has **not** been enabled.

## 1. Requirements and status

Sources:
- IDBank, *Rules for servicing card payments at points of sale* (RL_0230_00_01), clause 42(3) items a–o and the related clauses.
- IDBank's V-POS product page.
- Idram's merchant interface description. Idram's public documents give no separate list of website-content rules, so Idram's integration requirements are covered in §8.

| # | Requirement | Status | Where / evidence |
|---|---|---|---|
| 42(3)a | Logos of payment and settlement systems | **PENDING** | Admin → Legal → Payment logos (IDBank, ArCa, Visa, Mastercard, Idram). A logo appears only if an image is uploaded, it is switched on, **and** its payment method works. Official images have not been supplied yet. |
| 42(3)b | Full description of goods and services | **FAIL** | All 9 products are placeholders: 0 ֏ prices, "temporary" text, and photos of other brands' bottles. The laboratory visit price is entered in Admin (not yet set). |
| 42(3)c | Goods and money return policy | **PENDING** | `/policies/returns` is drafted in hy/ru/en. Waiting for the return period, conditions, refund times and the cash-on-delivery refund method. |
| 42(3)d | Customer service contact (e-mail or phone) | **PENDING** | Shown in the footer on every page, on `/contact` and in the policies. The fields are empty until entered in Admin. Nothing was invented. |
| 42(3)e | Business location on the confirmation and payment page | **PENDING** | The checkout shows "Seller: name, address" once entered. The bank's hosted payment page is set up by the bank. |
| 42(3)f | Transaction currency | **PASS** | All prices are in AMD (֏). An AMD note appears in the footer, on product pages and at checkout. The database only allows AMD. |
| 42(3)g | Delivery policy | **PENDING** | `/policies/delivery` is drafted. Delivery methods and prices are filled in automatically from Admin → Delivery settings. Waiting for the delivery area and times. |
| 42(3)h | Delivery to multiple addresses | **PENDING** (publication) | The delivery policy says one order goes to one address, which is how the system works. |
| 42(3)i | Customer data privacy policy | **PENDING** | `/policies/privacy` and `/policies/personal-data` (Law of the Republic of Armenia on Protection of Personal Data) are drafted. Waiting for the data-retention periods and company details. |
| 42(3)j | How card data is kept secure | **PASS** (site) / **PENDING** (policy publication) | The checkout notes say card data is entered only on the bank's page. The Terms, Privacy and Personal Data policies describe TLS, 3-D Secure and that card data is never stored. |
| 42(3)k | Prescription drugs | N/A | Not sold. |
| 42(3)l–m | Disclosure if copies of branded goods are sold | **FAIL / owner decision** | Demo images show another brand's bottles and must be removed. If any product is "inspired by" another brand, this must be disclosed. |
| 42(3)n | Recurring charges | N/A | No subscriptions. |
| 42(3)o | Notice that the customer is redirected to another site to pay | **PASS** | Checkout: "To pay by card or Idram you will be redirected to the payment provider's secure page…" in all three languages. |
| 42(17) | Payment terms | **PENDING** | Terms §4–6, drafted. |
| 42(18) | Restrictions under Armenian law | **PENDING** | Owner and lawyer to confirm whether any apply. |
| 28 | No surcharge for card payments | **PASS** | Pricing is the same for every payment method; this is stated in the Terms and at checkout. |
| 42(7) / 17 | Operations in AMD only | **PASS** | |
| 42(4), 42(6) | Keep electronic receipts for 1 year; provide proof on request | **PASS** (system) | Orders, payments, payment events and policy acceptances are never deleted. Admin → Payment transactions shows them. |
| 43, 47–48 | Refunds only through the bank | **PASS** | Card refunds go only through the gateway's refund call. There is no manual "mark as refunded" for card payments. Stated in the Refund policy. |
| 41(1) | 3-D Secure | **PENDING** | Applied by the bank on its hosted page. Depends on the IDBank integration. |
| — | HTTPS (Armenian banks generally require it; e.g. Armeconombank's published vPOS requirements) | **PENDING** (deployment) | HSTS added to nginx. Production refuses `http` public URLs for payments. HTTPS itself is set up by the TLS proxy at deployment. |
| — | Mandatory information in Armenian, Russian and English | **PASS** (mandatory info) / **PENDING** (content) | Policies, the whole interface (469 strings), contacts, checkout, booking, e-mails and error messages exist in all three languages. Marketing pages and products have no Russian text yet, so they fall back to English. |
| — | Armenian grammar and terminology | **PENDING** (review) | Written carefully and token grammar checked. Needs a native legal reviewer before publication. |
| — | Terms accepted before payment; version and time recorded | **PASS** | Mandatory checkbox at checkout and booking. The server checks the published versions (409 `POLICY_CHANGED` if a policy changed). One row per policy per order or booking, with version, time, locale, IP and user agent. |
| — | Policies readable without signing in | **PASS** | `/policies/*` and `/api/v1/public/legal/*` are public. |
| — | Legal links in the footer, checkout, booking and registration | **PASS** | |
| — | Only supported and enabled payment methods shown | **PASS** | Checkout lists only methods that work. Logos appear only for working methods. Methods that aren't working are not offered at all. |
| — | No test payment screens in production | **PASS** | Production server: test bank routes return 404, test gateway refused, test mode not allowed. |
| — | No exposed credentials | **PASS** | No secrets in the repository (`backend/.env` is git-ignored). Gateway secrets are encrypted at rest and never returned. |
| — | No broken links | **PASS** | 85 pages crawled in en/hy/ru: 0 broken links, 0 failed requests, 0 JavaScript errors. |
| — | No placeholder content / demo products / fake contacts | **FAIL** | Placeholder copy on 45 pages (brand pages, homepage, products). 9 demo products. No fake contact details (fields are empty). |
| — | Mobile and desktop | **PASS** | 390 px: no horizontal overflow on policy, contact, checkout or booking pages (two layout bugs fixed). Header checked from 1241 to 1920 px. |
| — | Server-side payment verification and status handling | **PASS** | Verified lifecycle from the previous audit; payment suite still passes. |
| — | Live IDBank card processing | **PENDING** (bank) | See §8. |

## 2. Changes made

**Legal policies (new):**
- Six policies (Terms, Privacy, Personal Data Processing, Cancellation, Refund and Return, Delivery and Service Provision), versioned, each in Armenian, Russian and English. They replace the placeholder pages ("Temporary content…"), which are no longer served; the old addresses redirect.
- The drafts describe how the site really works. Every business decision is a `{{field}}` filled from Admin. Fields that come from the system (delivery methods and prices, enabled payment methods, payment window, visit length, number of guests) fill in automatically.
- Publishing is refused while:
  - any field is empty;
  - any language is incomplete;
  - the languages differ in their number of sections.
- Publishing saves the final text. Published versions cannot be changed or deleted (enforced in the database). Earlier versions stay readable at `/policies/<key>/v/<n>`.

**Acceptance:**
- Mandatory checkbox at checkout and in the booking form, with links to each policy.
- The server checks the current versions and records them for each order and booking.
- In production, no order or booking is accepted until the Terms are published.

**Business details:** Admin form for:
- company details (legal name, tax ID (ՀՎՀՀ), registration number, legal and business addresses), each in three languages where text;
- phone, e-mail, working hours and social links;
- conditions: return, refund and complaint deadlines; delivery area and times; cancellation rules; laboratory price and payment; data retention.

These appear in the footer, on the new `/contact` page, at checkout and in the policies.

**Payment logos:** managed in Admin. Only PNG, WebP or JPEG files from the media library are accepted (no SVG). A logo is shown only while its payment method actually works.

**Russian:** full Russian language under `/ru`:
- interface (469 strings), API messages and e-mails;
- three-language switcher;
- Russian delivery, gift-wrap and booking-service names;
- Russian fields in the admin editors for products, collections, categories, delivery and promotions;
- Idram's page opens in Russian;
- return links from the bank keep the language.

**Admin → «Իրավական էջեր»:**
- policy editor with Armenian/Russian/English tabs, a live preview and a list of the fields;
- sections are added, removed and moved in all languages at once;
- save draft, publish (separate `legal.publish` permission), discard draft;
- version history, including how many customers accepted each version;
- business details, conditions, payment logos;
- a merchant-readiness checklist.

**Fixes found during the audit:**
- A 0 ֏ (unpriced) product could be ordered for free. It is now blocked with "not on sale".
- The booking page was 71 px too wide on phones.
- On mobile, the version line overlapped long page titles.
- The three-language switcher overlapped or nearly touched "Arsenyan" in the header on screens narrower than about 1366 px.
- nginx dropped its security headers on `index.html` and `/assets/`, because a `location` with its own `add_header` does not inherit them. HSTS was also added.
- When the laboratory cancelled a booking, the visitor was not e-mailed, although the policy says they are. That e-mail now exists in all three languages.
- Placeholder texts ("Temporary slogan", "temporary text", "Gift wrapping: free") were removed from the interface.
- Checkout no longer shows switched-off payment methods as "temporarily unavailable".

## 3. Page addresses

Each storefront page also exists under the `/hy` (Armenian) and `/ru` (Russian) prefixes.

| Page | Address |
|---|---|
| Terms and Conditions | `/policies/terms` |
| Privacy Policy | `/policies/privacy` |
| Personal Data Processing Policy | `/policies/personal-data` |
| Cancellation Policy | `/policies/cancellation` |
| Refund and Return Policy | `/policies/returns` |
| Delivery and Service Provision Policy | `/policies/delivery` |
| Earlier policy version | `/policies/<key>/v/<version>` |
| Contact | `/contact` |
| Checkout | `/checkout` |
| Booking | `/booking`, `/laboratory` |
| Registration | `/register` |
| Admin | `/admin/legal` |
| Public API | `GET /api/v1/public/legal`, `GET /api/v1/public/legal/policies/:key[/versions/:n]` |

## 4. Modified files

- **New:**
  - `database/migrations/0009_legal_compliance.{up,down}.sql`
  - `backend/src/modules/legal/{legal.defaults,legal.tokens,legal.service,legal.routes}.js`
  - `backend/src/locales/ru.json`
  - `backend/tests/integration/legal.test.js`
  - `frontend/src/i18n/locales/ru.json`
  - `frontend/src/components/legal/{Legal.jsx,legal.module.css}`
  - `frontend/src/pages/legal/{PolicyPage.jsx,ContactPage.jsx,legal.module.css}`
  - `frontend/src/pages/admin/legal/{LegalAdmin.jsx,legal.module.css}`
  - `VPOS_COMPLIANCE_REPORT.md`
- **Backend:**
  - `src/routes.js`, `src/middleware/locale.js`, `src/utils/i18n.js`, `src/locales/{en,hy}.json`
  - `src/modules/admin/{admin.routes,catalog.admin,commerce.admin,config.admin,translated.crud}.js`
  - `src/modules/{account/account.validators,auth/auth.validators}.js`
  - `src/modules/bookings/{bookings.routes,bookings.service}.js`
  - `src/modules/catalog/catalog.repository.js`
  - `src/modules/checkout/{checkout.service,checkout.validators}.js`
  - `src/modules/pricing/pricing.service.js`
  - `src/modules/payments/lifecycle.service.js`
  - `src/modules/settings/settings.service.js`
  - `src/integrations/payments/idram.provider.js`
- **Frontend:**
  - `src/i18n/{index.jsx,locales/en.json,locales/hy.json}`
  - `src/cms/SiteContent.jsx`
  - `src/store/ThemeContext.jsx`
  - `src/services/endpoints.js`
  - `src/utils/format.js`
  - `src/routes/AppRoutes.jsx`
  - `src/layouts/AdminLayout.jsx`
  - `src/components/layout/{Footer.jsx,LanguageSwitcher.jsx,nav.js,layout.module.css}`
  - `src/components/cart/CartLine.jsx`
  - `src/pages/checkout/{Checkout.jsx,Cart.jsx,checkout.module.css}`
  - `src/pages/booking/{BookingSection.jsx,booking.module.css}`
  - `src/pages/{product/Product.jsx,shop/Shop.jsx,auth/AuthPages.jsx,account/ProfilePages.jsx}`
  - `src/pages/admin/{AdminPages.jsx,Catalog.jsx,Config.jsx,Sales.jsx}`
- **Other:**
  - `database/seeds/001_reference.sql`
  - `infrastructure/nginx/web.conf`
  - `docs/deployment/DEPLOYMENT.md`
  - `desktop/test/e2e.cjs`

## 5. Test and build results

| Check | Result |
|---|---|
| Backend test suite (`npm test`) | **91 / 91 passed**, including the new legal suite (15 tests: permissions, drafts, publish blocked without details, immutability, acceptance at checkout and booking, version change, logos, unpriced products, Russian e-mails) |
| Migration 0009, fresh database | up → down → up → verify **OK** |
| Migration 0009, database with published policies | `down` refuses safely (legal records kept) |
| Browser: legal, admin, checkout, booking, contact, mobile (`legal.cjs`) | **13 / 13** |
| Booking on `/hy/booking` and `/hy/laboratory` | **21 / 21** each |
| Payments | **8 / 8** |
| Christmas mode | **11 / 11** |
| Website Editor | **32 / 32** |
| Windows desktop admin | **16 / 16** end-to-end, **13 / 13** unit |
| Link crawl (en/hy/ru) | 85 pages: 0 broken links, 0 failed requests, 0 JavaScript errors; placeholder copy on 45 pages |
| Production-mode server | policies public; admin 401; test bank 404; card unavailable, so no card logos |
| Frontend production bundle (minified, esbuild) | 0 errors, 0 warnings, 59 chunks, largest 169 KB |
| **Frontend `npm run build` (Vite)** | **NOT RUN** (see below) |
| nginx syntax (`nginx -t`) | **NOT RUN** (nginx not available here) |

Why `npm run build` was not run:
- The npm registry is blocked in this environment and in the Linux shell on your computer.
- Your folder has only the Windows build tools.
- Computer use cannot type into terminals.

## 6. Admin capabilities

| Requirement | How it works in Admin |
|---|---|
| Edit all policies in three languages | Policy editor with Armenian / Russian / English tabs |
| Update contact information | «Ընկերության տվյալներ» tab |
| Manage delivery and cancellation conditions | «Պայմաններ» tab, plus Delivery settings for methods and prices |
| Manage payment logos | «Վճարային լոգոներ» tab |
| Publish policy updates | Publish button, needs the `legal.publish` permission |
| View version history | History list with who published, when, and how many customers accepted each version |

Every change is written to the audit log.

## 7. Missing business information (for the owner to approve)

1. Legal name with legal form, in Armenian, Russian and English.
2. Tax ID (ՀՎՀՀ) and state registration number.
3. Legal address, and the shop / laboratory address, in three languages.
4. Customer-service phone, e-mail and working hours (three languages); social-media links if any.
5. Return conditions: whether returns of goods in proper condition are accepted, and on what conditions (for example, opened or tested perfume, packaging, who pays return shipping). Also the deadline in days.
6. When refunds are started (working days), and how cash-on-delivery orders are refunded.
7. Order cancellation by the customer: until which stage and how.
8. Complaint response time (working days).
9. Delivery area and delivery times.
10. Confirmation of the delivery prices: standard and pickup are both 0 ֏ now.
11. Confirmation of the gift-wrap prices (0 ֏ now).
12. Gift card validity: approve business rule D16 (12 months, no expiry, …).
13. Laboratory visit price, how and when it is paid, and the online cancellation deadline.
14. How long personal data is kept, by category (orders, accounts, bookings).
15. Whether the Armenian version prevails if the language versions differ (a legal choice; IDBank does this on its own site).
16. Whether VAT is included in prices, if the company is a VAT payer.
17. Any restrictions under Armenian law (for example age limits), if applicable.
18. The real catalogue:
    - products with approved prices;
    - descriptions in Armenian, Russian and English;
    - the brand's own photos;
    - a disclosure if any product is "inspired by" another brand.
19. Final brand texts (slogan, homepage, brand pages), including Russian versions.
20. The production domain (Armeconombank, for example, requires an Armenian-registered domain; confirm whether IDBank does), the server IP address for the bank, and the HTTPS certificate.
21. Legal review of all six policies in all three languages.

## 8. Remaining production blockers

1. **IDBank card integration:**
   - IDBank's official API documentation, test and production merchant credentials, callback/return URL registration and an IP allow-list.
   - Confirm with IDBank which gateway protocol it uses. Many Armenian acquirers use the ArCa vPOS platform; the existing ArCa adapter is a placeholder and was not assumed to match.
   - Implement the adapter, test it in the bank's test environment (payment, decline, 3-D Secure, refund, reversal within 72 h), then switch to production mode.
2. **Idram:**
   - the merchant's Idram ID and secret key, entered in Admin;
   - Idram registration of the SUCCESS / FAIL / RESULT URLs;
   - checking the checksum field order against Idram's current merchant documentation;
   - a live test payment and refund.
3. **Official logos:** IDBank, ArCa, Visa, Mastercard and Idram, from the bank or the payment systems' brand guidelines, uploaded in Admin.
4. **Business information (§7)**, then publication of the six policies after legal review.
5. **Content:** replace all placeholder products, images and texts; remove photos of other brands' products; switch on Launch mode.
6. **Deployment:**
   - HTTPS on the production domain, with `PUBLIC_API_URL` and `PUBLIC_WEB_URL` set to `https://…`;
   - `TRUST_PROXY=2`, `COOKIE_SECURE=true`, `PAYMENT_CONFIG_KEY` set;
   - the `worker` service running and SMTP configured;
   - run `npm run build` and `nginx -t`.
7. **Bank obligations after approval** (procedures for the business, not software):
   - check suspicious transactions daily (fraud.monitoring@idbank.am);
   - keep transaction records for at least 1 year;
   - send cancellations through ATM.Merchant@idbank.am or IDBusiness;
   - notify the bank of any address or domain change.

## 9. Sources

- IDBank — Rules for servicing card payments at points of sale (RL_0230_00_01): https://idbank.am/upload/iblock/9be/ukbsqq39z1s74z4hc4vce17rro8bk24x/RL_0230_00_01_pos_eng.pdf
- IDBank — V-POS (virtual POS terminal): https://idbank.am/en/business/instruments/trade-finance/v-pos-virtual-pos-terminal-0/
- Armeconombank — vPOS requirements (reference for Armenian practice: HTTPS, Armenian domain, policies): https://www.aeb.am/en/vpos
- Idram Payment System merchant interface description: https://totalarmenia.am/image/uploads/67b998ad99ac7.pdf
