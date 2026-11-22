# Payments — card gateway integration

**Status:** the payment lifecycle, security, admin screens and tests are complete and run end-to-end against the
**mock gateway** (a local simulated bank). **Real bank payments are NOT production-ready** — the Ameriabank and
ArCa adapters are placeholders until each bank's official API documentation and test credentials are received
(see §7).

## 1. Architecture

```
Checkout (React) ──POST /checkout/orders──▶ checkout.service (T3: re-price on locked stock, hold stock, pending order,
      │                                      payment attempt 'created' with the SERVER-computed amount)
      │◀── paymentAction {redirect | pending | failed}
      ▼
Bank hosted payment page (card data entered ONLY there)
      │ customer pays / declines / cancels
      ├──▶ signed notification ──▶ POST /payments/card/callback/:gateway ─┐  signature + replay window + dedupe
      └──▶ browser return ───────▶ GET  /payments/return/:paymentRef ────┤  (never trusted for the outcome)
                                  reconciliation job (every 60 s) ───────┤
                                  Admin "Ստուգել բանկում" ───────────────┤
                                                                         ▼
                                   lifecycle.verifyPayment → adapter.getStatus (server-to-server)
                                   strict amount + currency check → payments.applyOutcome (conditional, idempotent)
                                   → order received/paid, stock committed, confirmation e-mail (exactly once)
```

* `src/integrations/payments/gateways/` — adapters with one contract (`index.js` documents it): `initPayment`,
  `getStatus`, `refund`, `testConnection`, optional `parseCallback`, plus the field list that drives the admin form.
  `mock.gateway.js` (complete simulated bank, dev/test only), `ameriabank.gateway.js`, `arca.gateway.js`
  (placeholders), `errors.js` (timeouts are *uncertain*), `http.js` (HTTPS-only helper for real adapters).
* `src/integrations/payments/secretBox.js` — AES-256-GCM encryption of credentials (key = `PAYMENT_CONFIG_KEY`).
* `src/modules/payments/gatewayConfig.service.js` — configuration, connectivity test, activation rules, availability.
* `src/modules/payments/lifecycle.service.js` — init, verification, callbacks, return, reconciliation, refunds.
* `src/modules/payments/payments.service.js` — shared `applyOutcome` (also used by the Idram checksum callback),
  hold expiry, public status.
* `src/modules/admin/payments.admin.js` — admin API; `frontend/src/pages/admin/payments/PaymentsAdmin.jsx` — UI.

### Statuses
Payment attempt (`payments.status`), separate from order fulfilment (`orders.status`):
`created` → `pending` (customer at the bank) → `paid` | `failed` | `cancelled` | `expired`;
`processing` = outcome unknown (timeout) — resolved only by verification; `refunded` / `partially_refunded` only
after the bank confirms. Every change is written to `payment_status_history` by a database trigger.

### Guarantees
| Rule | How |
|---|---|
| Never paid from a redirect / unverified callback | outcome is always re-read with `getStatus`; callbacks only trigger it |
| Never trust browser amounts | amount = server quote (`orders.total_amd`), checked again against the bank's answer |
| No duplicate confirmation | `UNIQUE(provider, provider_event_id)`, conditional updates, `payments_one_paid_per_order_uq` |
| No duplicate charge | idempotent checkout (`Idempotency-Key`), bank attempt reused on replay, retry refused while an attempt is `processing`, open attempts verified before a new one, order-row lock, double payments flagged `DUPLICATE_CHARGE` for refund |
| Replay protection | signed notifications older than 15 min rejected; replayed event ids absorbed |
| Timeouts | `processing`, never success/failure; reconciliation with back-off (1→15 min); attempts unknown to the bank after 5 min → `failed` |
| Expiry | attempt expires with the stock hold; expired attempts are still checked for 24 h (late payments handled by the existing late-payment rules) |
| No card data | hosted pages only; payloads allow-listed + Luhn-masked; DB CHECK constraints reject card numbers |
| Secrets | encrypted at rest, write-only API, redacted in logs (`config/logger.js`) and audit diffs |
| Production | adapters must support production mode, public URLs must be HTTPS, a test-mode gateway cannot take payments on a production server, the mock gateway is refused when `NODE_ENV=production` |

## 2. Database (migration `0008_payment_gateways`)
`payment_gateway_configs` (one row per adapter, one active), new columns on `payments` (`payment_ref`, `gateway`,
`gateway_mode`, `currency`, `redirect_url`, `expires_at`, `verified_*`, `verify_attempts`, `next_verify_at`,
`last_verify_error`, `provider_response`, `refunded_amd`; statuses `processing`, `expired`),
`payment_status_history` (+ trigger), `payment_refunds`, `payment_mock_gateway_transactions` (mock bank only),
permission `payments.view`. Additive: no existing rows are changed. `down` refuses if new statuses are in use.

## 3. Setup
```bash
# 1. encryption key for gateway credentials (keep it in the server's secret store)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # → PAYMENT_CONFIG_KEY in backend/.env
# 2. database
cd backend && npm run migrate
# 3. development only: the mock gateway
PAYMENT_SANDBOX_ENABLED=true   # never in production (the server refuses to start)
# 4. the worker runs the reconciliation job
npm run worker
```
Production also needs `PUBLIC_API_URL` / `PUBLIC_WEB_URL` on HTTPS (callback and return URLs are built from them),
`TRUST_PROXY=2` behind a TLS proxy + the web container's nginx (otherwise all customers share one rate-limit bucket),
SMTP settings (order confirmation e-mails stay queued without them), and the `worker` service running.

## 4. Admin Panel
**Վճարման կարգավորումներ (Payment settings)**, permission `payments.manage`:
1. Switch **Բանկային քարտ (առցանց)** on/off (cash on delivery and Idram toggles are on the same page).
2. Select the bank gateway on the left; only its fields are shown. Choose **Թեստային / Production**.
3. Enter the credentials. Secret fields are never displayed again; "✓ Պահպանված (գաղտնագրված)" shows that a value is
   stored; type a new value to replace it, "Մաքրել" to remove it.
4. **Պահպանել** → **Ստուգել կապը** (connectivity / credentials test) → **Ակտիվացնել**. Activation requires a passed
   test after the last change. Saving changes resets the test.

**Idram** credentials (receiver account `EDP_REC_ACCOUNT` and secret key) are entered on the same page under the Idram
toggle and stored with the same encryption; the old `IDRAM_RECEIVER_ID` / `IDRAM_SECRET_KEY` variables are only a
fallback when nothing is saved in the Admin Panel.

**Վճարային գործարքներ (Payment transactions)**, permission `payments.view`: search (order number, our transaction id,
bank transaction id, customer e-mail), filters (method, status, dates), detail with the verified bank response,
status history, events (signature validity, processing result), refunds and admin actions; **Ստուգել բանկում**
re-verifies safely; refunds (`payments.manage`) are recorded only when the bank confirms. There is no way to mark an
online payment as paid by hand.

Mock bank test credentials (development only): Merchant ID `MOCK-MERCHANT-001`, API key `mock_sk_test_7f3a9c21`,
notification secret `mock_whsec_test_51d0e8`.

## 5. Tests
`backend/tests/integration/payments.test.js` (19), `idram.test.js` (5), `payment-gateways.test.js` (adapter contract, 3),
`giftcards.test.js` (gift card issued once after a verified payment). No real financial transaction is made.
The whole backend suite (`npm test`) runs 76 tests.

## 6. Credentials still missing
| Gateway | Needed from the bank (confirm the exact names in the bank's documents) |
|---|---|
| Ameriabank vPOS | Client ID, API username, API password (test **and** production sets), merchant/terminal identifiers if issued, the vPOS technical documentation |
| ArCa member bank | API username, API password (test and production), merchant/terminal identifiers if issued, which bank acquires, the merchant API documentation |
| Idram | receiver account + secret key (enter in Admin → Payment settings); the checksum field order and the pre-check behaviour must be re-verified with Idram's merchant documentation; Idram has no status query in this integration, so its signed result callback is the confirmation |

## 7. Bank-specific work that requires the official documentation
For each bank (only its `*.gateway.js` file changes):
1. API base URLs for test and production; authentication method.
2. Payment registration request/response fields, amount format (AMD minor units?), language, description limits,
   how the return URL and the merchant order reference are passed, and whether our `payment_ref` can be used to look
   a transaction up when the init answer is lost (needed for the "uncertain init" path).
3. Status query endpoint and the full list of status codes → map to `pending | paid | failed | cancelled | refunded |
   partially_refunded | not_found`.
4. Notifications: whether the bank sends them, their format and **signature algorithm** (implement `parseCallback`),
   or rely on return + reconciliation only.
5. Refund / reversal endpoints and partial-refund support.
6. Then set `implemented: true`, run `payment-gateways.test.js` against the bank's test environment
   (`GATEWAY_CONTRACT=<key>` …), do a manual test payment on the bank's test page, and only then switch to production
   mode in the Admin Panel.
