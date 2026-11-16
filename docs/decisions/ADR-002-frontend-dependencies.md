# ADR-002: Frontend dependencies (deviation from Phase 2 §A.1)

Status: accepted. Date: 2026-11-12.

## Decision
| Concern | Phase 2 plan | Implemented | Why |
|---|---|---|---|
| Routing | react-router-dom 6 | **react-router-dom 6** (unchanged) | standard; needed for nested layouts and lazy routes |
| i18n | i18next + react-i18next | **first-party `src/i18n`** (≈80 lines: provider, `t()`, interpolation, theme-specific keys `key@christmas`, `<html lang>`) | the app needs only key lookup + interpolation; two locales, no plurals beyond what the copy needs |
| Server state | TanStack Query | **first-party `useApi` / `useMutation` hooks** (`src/hooks`), with request de-duplication, refetch on focus for the theme poll, and invalidation by key | the cart, catalog and admin tables need cache-by-key + invalidate; nothing more |
| Forms | react-hook-form + zod | **first-party `useForm` + zod** (zod schemas mirror backend validators) | small forms; zod stays the single validation language with the backend |
| Dates | date-fns | `Intl.DateTimeFormat` + Armenian month names from Figma | no extra dependency |

## Reasons
1. Fewer runtime dependencies for a long-lived store that will share its API with native apps (smaller bundle, smaller supply-chain surface).
2. **Verifiability in this build environment**: package installs were blocked during Phase 3, but React, React DOM, zod, esbuild and Playwright were available locally. Using them allowed the frontend to be built and **screenshot-compared against Figma** before the network was enabled. React Router is the only external runtime dependency besides React; for the local preview only, `tools/preview/router-shim.js` stands in for it (never shipped).

## Consequences
The first-party modules are covered by unit tests (`src/**/*.test.js`). If later requirements outgrow them (e.g. offline cache for the web app), they can be swapped for TanStack Query / i18next without changing page components, because pages only use the hook interfaces.
