# API

- Base path: `/api/v1`. The interactive OpenAPI documentation is served at `/api/docs`. Export it to a file with `npm run openapi:export` (in `backend/`).
- **Web clients** use the httpOnly cookie `aop_session` and send `X-CSRF-Token` on writes. **Mobile apps** send `Authorization: Bearer <token>` and `X-Client: mobile` (no cookies, no CSRF).
- Locale comes from `Accept-Language` (`en` default, `hy`). Errors are JSON: `{ "error": { "code", "message", "details?" } }`. See `ERRORS.md`.
- Writes that can be retried by the network (place order, book a slot, lab request, payment retry) accept an **`Idempotency-Key`** header. The same key returns the same result, and the same key with a different body returns 409 `IDEMPOTENCY_MISMATCH`.
- **Money is never computed by clients.** The cart and quote responses carry all totals and a `pricingHash`. Placing an order sends the hash back, and if prices or promotions changed the API answers `409 PRICING_CHANGED`.

| Area | Prefix | Highlights |
|---|---|---|
| Public | `/public` | `bootstrap` (theme, active 5+1, delivery, gift wrap, payment-method availability), `theme` (cheap poll) |
| Content | `/content` | `homepage` (sections in admin order, with collections / featured products / wraps resolved), `pages/{path}` |
| Catalogue | `/products`, `/filters`, `/search/suggest` | cards, product detail, similar products |
| Auth | `/auth` | register, login, logout, me, forgot / reset password, accept-invite |
| Cart | `/cart` | items, gift-card lines, promo code, applied gift cards — every response is the full priced view |
| Checkout | `/checkout` | `quote`, `orders` (create), `orders/{n}/status`, `orders/{n}/retry-payment` (optional `paymentMethod`) |
| Payments | `/payments` | Idram result callback, card callback, sandbox (development only, refused in production) |
| Account | `/account` | dashboard, profile, settings, password, delete, orders, addresses, gift cards, bookings, notifications, scent passport |
| Booking | `/booking` | services, availability (month), slots (day), bookings (create, view, `.ics`, cancel) |
| Lab | `/lab-requests` | laboratory visit request |
| Gift cards | `/gift-cards` | options (designs, presets, custom range), check balance |
| Admin | `/admin/...` | permission-checked; see `/api/docs` (screens 90–B1) |
