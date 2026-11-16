# Error codes (selection)

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED` | `details[]` lists `{ path, code }` per invalid field |
| 401 | `UNAUTHENTICATED` | no or expired session |
| 403 | `FORBIDDEN`, `CSRF_TOKEN_INVALID` | missing permission / CSRF header |
| 404 | `PRODUCT_NOT_FOUND`, `PAGE_NOT_FOUND`, `ORDER_NOT_FOUND`, `BOOKING_NOT_FOUND`, `SLOT_NOT_FOUND` | — |
| 409 | `PRICING_CHANGED` | the quote changed since it was shown; re-read the cart |
| 409 | `INSUFFICIENT_STOCK`, `SLOT_FULL`, `SLOT_TOO_SOON`, `ORDER_NOT_PAYABLE`, `CANCEL_WINDOW_PASSED`, `IDEMPOTENCY_MISMATCH`, `IDEMPOTENCY_IN_PROGRESS` | concurrency / state conflicts |
| 429 | `RATE_LIMITED` | auth and form endpoints are rate-limited |
| 503 | `PAYMENT_METHOD_NOT_CONFIGURED` | the method is enabled but its credentials are missing |
