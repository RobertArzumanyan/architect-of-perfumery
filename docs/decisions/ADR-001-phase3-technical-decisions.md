# ADR-001: Phase 3 technical decisions

Status: accepted for implementation (technical decisions only; no business rule is decided here).
Date: 2026-11-12

These are engineering choices made while turning the approved Phase 2 architecture into code. Each one keeps Phase 2's intent and only adds what the Phase 3 brief requires (a backend that will also serve future iOS/Android apps).

## 1. Versioned API: `/api/v1`
Phase 2 used `/api/...`. Mobile apps can't be force-updated, so the contract has to stay stable while the web app evolves. All endpoints live under **`/api/v1`**; a future breaking change ships as `/api/v2` alongside it.

## 2. One session mechanism, two transports (web + mobile)
Phase 2 specified httpOnly cookie sessions stored in PostgreSQL. Native apps can't rely on cookies, so:
- Login creates a random 256-bit token. Only its SHA-256 is stored (`sessions.sid`).
- **Web:** the token is set as an `httpOnly; Secure; SameSite=Lax` cookie, and state-changing requests also need the CSRF header (double-submit token).
- **Mobile:** the same token is returned in the body when the client sends `X-Client: mobile`, and is used as `Authorization: Bearer <token>`. CSRF doesn't apply to bearer requests.
- One `sessions` table, one revocation path (logout, password change, admin deactivation), one RBAC layer.

## 3. API contract generated from validators
Request and response schemas are written once with **zod** and registered with `@asteasolutions/zod-to-openapi`. The OpenAPI 3.1 document is generated from the same schemas the server validates with, so the documentation can't drift. It's served at `/api/v1/openapi.json` and `/api/docs` (Swagger UI), and also exported to `docs/api/openapi.json`.

## 4. Open business decisions become admin-visible settings, not code
D01–D35 are still unresolved. Wherever the code must behave somehow, the behaviour reads from the `business_rules` table (migration 0002). Each row stores the **proposal default** from Phase 2, the decision ID, and `approved = false`. Admin shows these rows under "Settings → Business rules (pending approval)". Changing a rule needs no deploy. The code never hard-codes an unapproved business rule.

## 5. Migrations
`0001_initial_schema` is the Phase 2 Revision 2 schema, unchanged and approved. Phase 3 changes go in later migrations (`0002_…`), each documented in `docs/database/SCHEMA-CHANGELOG.md`.

## 6. Libraries (all mainstream, actively maintained)
Backend: express 4, pg 8, zod 3, bcryptjs (pure JS, so no native build on Windows/Docker), helmet, cors, express-rate-limit, cookie-parser, multer, sharp, pino/pino-http, nodemailer, swagger-ui-express, @asteasolutions/zod-to-openapi. Tests: the built-in `node:test` runner + supertest against a real PostgreSQL.
Frontend: Vite, React 18, react-router-dom 6, @tanstack/react-query, i18next/react-i18next, react-hook-form + zod, date-fns. Tests: Vitest, Playwright (visual and E2E).
