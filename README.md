# Architect of Perfumery

The Architect of Perfumery (AOP) e-commerce platform has one website with two admin-controlled themes, **Regular** and **Christmas**, built from the Figma file `AOP — Christmas + Regular`. It also exposes a documented API for future iOS and Android apps.

| Part | Stack | Folder |
|---|---|---|
| Storefront and admin (SPA) | React 18, React Router 6, Vite, CSS Modules, zod | `frontend/` |
| API and background worker | Node.js 22, Express 4, PostgreSQL client `pg`, zod and OpenAPI | `backend/` |
| Database | PostgreSQL 16: migrations, seeds, SQL verification tests | `database/` |
| Container setup | Docker Compose, nginx | `docker-compose.yml`, `infrastructure/` |
| Documentation | Figma analysis, architecture, decisions, API, operations | `docs/` |

Everything is written in JavaScript (no TypeScript), as requested.

## Quick start (Docker)

```bash
cp .env.example .env                    # set POSTGRES_PASSWORD and the other values; never commit .env
cp backend/.env.example backend/.env    # SMTP, Idram, card gateway credentials live here only
docker compose up -d --build
docker compose exec api npm run migrate
docker compose exec api npm run seed                 # reference data (roles, permissions, delivery, wraps …)
docker compose exec api npm run seed:placeholders    # optional: the temporary Figma content (marked placeholder)
docker compose exec -it api npm run create-admin     # prompts for e-mail and password (input hidden)
```

Open `http://localhost:8080`. Armenian is under `/hy`, and the admin is at `/admin`. The API documentation (OpenAPI / Swagger UI) is at `/api/docs`.

## Local development (Windows / macOS / Linux, no Docker)

You need **Node.js 20+** and **PostgreSQL 16** running locally.

```bash
# 1) database (once): create a role and a database
psql -U postgres -c "CREATE ROLE aop LOGIN CREATEDB PASSWORD 'choose-a-password'"
psql -U postgres -c "CREATE DATABASE aop OWNER aop"

# 2) API — copy backend/.env.example to backend/.env and set DATABASE_URL, e.g.
#    DATABASE_URL=postgres://aop:choose-a-password@localhost:5432/aop
cd backend
npm install
npm run migrate
npm run seed:demo          # reference data + Figma placeholder content + DEV-ONLY demo prices/stock/5+1 promotion
npm run create-admin       # asks for the admin e-mail and password (min 12 chars)
npm run dev                # API on http://localhost:4000  (docs: /api/docs)

# 3) website — in a second terminal
cd frontend
npm install
npm run dev                # http://localhost:5173  (proxies /api to :4000)
```

* English: `http://localhost:5173/` · Armenian: `http://localhost:5173/hy` · Admin: `http://localhost:5173/admin`
* Christmas Mode: Admin → top bar switch (or A7 Settings). Every visitor sees the change within a minute.
* Test card payments in development: choose **Card** at checkout → the sandbox page → "Simulate successful / failed payment".
* `seed:demo` is development-only (refused when `NODE_ENV=production`). Production uses `npm run seed` (+ `seed:placeholders` before launch if wanted).

## Tests

Last full run: 2026-11-15 (see `docs/AUDIT-REPORT.md`).

| Suite | Command | Result |
|---|---|---|
| Backend unit + integration (real PostgreSQL 16) | `cd backend && npm test` | **53 / 53 pass** |
| Frontend unit (vitest) | `cd frontend && npm test` | 4 / 4 pass |
| End-to-end, desktop 1440 + mobile 390 (Playwright) | `cd frontend && npm run test:e2e` | **78 pass**, 2 skipped (admin on mobile) |

```bash
# backend: needs a role allowed to CREATE DATABASE (each run uses a throw-away database)
cd backend && TEST_DATABASE_ADMIN_URL=postgres://aop:…@localhost:5432/postgres npm test

# end-to-end: start the API (migrated + `npm run seed:demo`) and `npm run dev` in frontend/ first
cd frontend
npx playwright install chromium            # once
E2E_ADMIN_EMAIL=you@example.com E2E_ADMIN_PASSWORD='…' npm run test:e2e
```

The login endpoint is rate-limited; running the e2e suite many times in a row can return `RATE_LIMITED` until the API is restarted (or the window passes).

```bash
bash database/tests/sql-verification/race_tests.sh   # parallel-session race tests against a scratch DB
```

## Security essentials

- All secrets live in environment variables (`.env`, never committed). `.env.example` files list every variable without values.
- Card data is never entered on, stored in or logged by this system. Payment events are redacted, and a database CHECK rejects anything that looks like a card number.
- The Christmas Mode switch is one global database setting, toggled from the admin top bar or from A7 Settings.

## Where to read next

- `docs/PHASE-3-REPORT.md`: what is built, what has been tested, and what is still open.
- `docs/decisions/OPEN-DECISIONS.md`: the business rules that need the owner's approval (D01–D39).
- `docs/design/CONTENT-REGISTER.md`: every placeholder text and image to be replaced before launch.
- `docs/api/README.md`, `docs/database/MIGRATIONS-AND-BACKUP.md`, `docs/deployment/DEPLOYMENT.md`.
