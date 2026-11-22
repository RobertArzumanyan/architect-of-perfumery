# Architect of Perfumery — Windows Desktop Admin

**One website, one Backend, one database, two admin interfaces.**
The desktop app is a native Windows program (Electron) that shows the *same* React Admin Panel as the website,
bundled locally, and talks to the *same* Backend API. It has no database connection, no database credentials and
no business logic of its own — every read and write goes through the authorised Backend API, exactly like the web
Admin Panel.

```
 ┌────────────── Windows Desktop Admin (Electron) ──────────────┐          ┌───────────── Browser ─────────────┐
 │ renderer: shared React build (frontend/src) at app://admin   │          │ Web Admin Panel (same React code) │
 │   ↑ tiny validated preload bridge (window.aopDesktop)        │          └──────────────┬────────────────────┘
 │ main: app:// handler → static files + HTTPS proxy to the API │                         │ cookie session
 │       token in OS-encrypted storage (DPAPI), never in page   │                         │
 └──────────────────────────────┬───────────────────────────────┘                         │
                                │ HTTPS + Authorization: Bearer (X-Client: desktop)        │
                                ▼                                                          ▼
                     ┌─────────────────────────── Backend API (Node/Express) ──────────────────────────┐
                     │ same endpoints · same permissions · same validation · audit · cache invalidation │
                     └───────────────────────────────────────┬─────────────────────────────────────────┘
                                                             ▼
                                                      PostgreSQL (one)
```

## Requirements

| To build | To use |
|---|---|
| Node.js 20+ (build machine only), the frontend dependencies (`npm install` in `frontend/`), the desktop dependencies (`npm install` in `desktop/`). | Windows 10/11 x64. Nothing else: no Node.js, no PostgreSQL, no developer tools. |

## Commands (run inside `desktop/`)

| Command | What it does |
|---|---|
| `npm install` | Installs Electron and electron-builder (once). |
| `npm run dev` | Builds the shared frontend into `renderer/` and starts the app with developer tools (`--dev`). Point it to `http://localhost:4000` on the sign-in screen. |
| `npm start` | Starts the app with the last built renderer. |
| `npm run build` | Production build of the renderer (Vite, the project's own config) into `renderer/`. |
| `npm run dist` | Builds and packages for Windows → `dist/ArchitectOfPerfumery-Admin-Setup-<ver>.exe` (NSIS installer) and `dist/ArchitectOfPerfumery-Admin-Portable-<ver>.exe` (portable, no install). |
| `npm run dist:dir` | Unpacked app folder with `Architect of Perfumery Admin.exe` (quick check). |
| `npm test` | Unit tests of the main-process modules (security policy, token storage, proxy, connectivity). |

Packaging a Windows installer is best done on Windows (or with Wine on Linux/macOS). Code signing: set
`CSC_LINK` / `CSC_KEY_PASSWORD` for electron-builder if you have a certificate; unsigned builds show a SmartScreen
warning on first start.

**Default server.** Set `"aopDefaultServer": "https://your-domain"` in `package.json` before `npm run dist` so the
installed app connects without typing an address (the address can still be changed under *File → Server…*).
`AOP_SERVER_URL` overrides it for a single run.

**Backend.** Run `npm run migrate` in `backend/` once (migration `0007_desktop_sessions`: adds the `desktop` session
type; additive, no data changes). In production the nginx config already proxies `/api` and `/uploads` — nothing to
change. Use the same administrator accounts as on the website.

## How it works

* **Shared UI, not a fork.** `scripts/build-renderer.mjs` builds `frontend/` with its own Vite config. All admin
  screens, forms, validation (zod), API client (`services/http.js`), auth context, design system and the Visual
  Website Editor are literally the same files as the web. Desktop-only behaviour lives in `frontend/src/desktop/`
  and switches on only when `window.aopDesktop` exists, so the website is unaffected.
* **`app://admin` protocol** (`src/main/proxy.js`): static files of the bundled UI (with a strict CSP), and
  `/api/*`, `/uploads/*` forwarded to the Backend over HTTPS. The page keeps calling relative `/api/v1/...`.
* **Authentication** (same accounts, same `/auth/login`): the main process intercepts the login response, moves
  the session token into storage encrypted by Windows (Electron `safeStorage` → DPAPI) and removes it from the
  response. Every API call gets `Authorization: Bearer …`; the page never sees the token, cookies are never used.
  Passwords are never stored. Sessions are restored on start, expire on the server's normal TTL, and a 401 or a
  revoked session sends the app back to sign-in. Sign-out (status bar or *File → Sign out*, Ctrl+Shift+L) revokes
  the session on the server and deletes the encrypted file. Role-based permissions are enforced by the Backend;
  the UI shows only menu items the account may use, and non-staff accounts are refused at sign-in.
* **Synchronisation.** Both interfaces read/write the same database, so changes are shared immediately. The desktop
  app re-validates data on window focus (after 15 s), on F5 / Ctrl+R and after reconnecting (background reload that
  keeps open forms intact), and polls booking counters every 30 s like the web. Theme (Christmas mode) and website
  content use the existing version/poll mechanisms. Edit dialogs always load the current server version.
* **Visual Website Editor** runs unchanged: its preview iframe loads the bundled website from `app://admin` (same
  origin), all CMS calls go to the same draft/publish/revision endpoints. The preview iframe does not receive the
  desktop bridge.
* **Connectivity** (`src/main/connection.js`): pings the API (`/api/v1/public/theme`) every 20 s, every 3–30 s with
  back-off while offline, and every real request reports success/failure. The status pill (bottom right) shows
  *Միացված է / Կապ չկա*; offline shows a banner with *Retry*. Failed calls return an honest `NETWORK_ERROR` —
  nothing is reported as saved, nothing is queued or replayed automatically (no unsafe offline sync for orders,
  bookings or payments), typed form data stays in the open form so the admin can retry.

## Desktop features

Native window (min 1024×640, size/position remembered, maximise/minimise), splash screen, app icon, single
instance, Windows toast notifications (new bookings, completed downloads — click opens the right page), native file
pickers for uploads, save dialog for exports (e.g. Orders → *Արտահանել* CSV), keyboard shortcuts, offline indicator
and automatic reconnection, crash recovery prompt.

| Shortcut | Action |
|---|---|
| Ctrl+1 … Ctrl+8 | Dashboard · Orders · Products · Bookings · Customers · Website editor · Media library · Settings |
| F5 / Ctrl+R | Reload data from the server (no page reload) |
| Ctrl+Shift+R | Reload the window |
| Alt+← / Alt+→ | Back / forward |
| Ctrl+Z / Ctrl+Shift+Z, Ctrl+S, Esc | Undo / redo / save / deselect in the Website editor |
| Ctrl+= / Ctrl+- / Ctrl+0, F11 | Zoom, full screen |
| Ctrl+Shift+L | Sign out |
| Ctrl+Q | Quit |

## Feature parity checklist

Every admin route of the web is the same component in the desktop app (`frontend/src/routes/AppRoutes.jsx`).

| Area | Web route | Desktop | Notes |
|---|---|---|---|
| Dashboard & statistics | `/admin` | ✅ same screen | |
| Sales analytics / reports | `/admin/analytics` | ✅ | |
| Orders & statuses, CSV export | `/admin/orders` | ✅ | export → Windows save dialog |
| Products | `/admin/products` | ✅ | tested: edit + sync both ways |
| Collections, Categories | `/admin/collections`, `/admin/categories` | ✅ | |
| Inventory / stock | `/admin/inventory` | ✅ | |
| Customers | `/admin/customers` | ✅ | |
| Scent passports, Gift cards | `/admin/scent-passports`, `/admin/gift-cards` | ✅ | |
| Bookings calendar & management (incl. Laboratory bookings) | `/admin/bookings-calendar`, `/admin/bookings` | ✅ | + native notification on new booking; tested |
| Promotions | `/admin/promo` | ✅ | |
| Visual Website Editor | `/admin/site-editor` | ✅ | tested: edit, preview, publish |
| Media library | `/admin/media` | ✅ | |
| Content, Homepage | `/admin/content`, `/admin/homepage` | ✅ | |
| Colours / typography (Design & Colors) | inside the editor | ✅ | |
| Regular / Christmas switch | admin top bar | ✅ | tested both directions |
| Users & roles, invitations | `/admin/users`, `/admin/accept-invite/:token` | ✅ | |
| Notifications | `/admin/notifications` | ✅ | |
| Settings, Payments, Delivery | `/admin/settings`, `/admin/payments`, `/admin/delivery` | ✅ | |
| Multilingual content (hy/en) | all of the above | ✅ | |

## Security (Electron checklist)

`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` (also in sub-frames), `webSecurity: true`, no
`<webview>`, DevTools only with `--dev`; minimal frozen preload API; every IPC handler checks the sender is the main
frame of the app window and validates arguments; navigation and redirects limited to `app://admin`, new windows
denied (https/mailto links open in the system browser, `file:`/`javascript:`/custom schemes blocked); all permission
requests denied except notifications; strict Content-Security-Policy; HTTPS required for remote servers (HTTP only for
`localhost` development); certificate validation untouched; no database credentials in the app; token encrypted at
rest by the OS (memory-only if OS encryption is unavailable); `Set-Cookie` stripped and page-supplied
`Authorization`/`Cookie` headers never forwarded.

## Files

```
desktop/
  package.json            scripts + electron-builder config (NSIS installer, portable exe, icon, version info)
  build/icon.ico|png      application icon (generated by scripts/make-icons.cjs from the brand logo)
  scripts/build-renderer.mjs, scripts/make-icons.cjs
  src/main/main.js        windows, splash, menu/shortcuts, IPC, notifications, downloads, security hooks
  src/main/proxy.js       app:// protocol: bundled UI + authenticated HTTPS proxy to the Backend
  src/main/tokenStore.js  session token in OS-encrypted storage
  src/main/connection.js  connectivity monitor, back-off, reconnection
  src/main/security.js    URL/route/notification policies
  src/main/settings.js    server address, window bounds
  src/preload/preload.js  the only bridge to the page
  src/splash/             splash screen
  test/unit.test.js       npm test
  test/harness.cjs, test/preload-stub.js, test/e2e.cjs   end-to-end test of the renderer + main-process networking
frontend/src/desktop/     desktop-only UI: sign-in, connection status/offline banner, menu/notification glue
```

## Testing status

* `npm test` — 13 unit tests (security policy, token encryption/restore/clear, proxy: CSP, path traversal, token
  never returned to the page, bearer forwarding, cookie stripping, uploads, 401 → session cleared, network error →
  503, redirects blocked; connectivity monitor).
* `test/e2e.cjs` — 16 end-to-end checks of the mandatory workflow (launch → login → dashboard → products edit and
  Web-Admin cross-check both ways → booking notification + confirm + Web-Admin check → Visual Editor edit / preview /
  publish → public site → Christmas mode both ways → close/reopen with session restore → network loss and
  reconnection → server-side session revocation → sign-out). It runs the renderer in Chromium against the real
  Backend and PostgreSQL, through the real `proxy.js`, `tokenStore.js`, `connection.js` and `security.js`;
  Electron's `protocol.handle`, IPC, `safeStorage` and `Notification` are replaced by the harness.
* **Not verified yet:** launching the real Electron binary, DPAPI encryption, native toasts, and `npm run dist`
  (the installer) — these need `npm install` with internet access and a Windows machine.
