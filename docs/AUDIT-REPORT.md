# Աուդիտ, փորձարկում և ուղղումներ — 2026-11-15

Այս փաստաթուղթը նկարագրում է նախագծի ամբողջական ստուգումը. ինչն է իրականում գործարկվել, ինչ սխալներ են գտնվել ու ուղղվել, և ինչն է դեռ բաց։

## 1. Ինչպես է ստուգվել

Նախորդ փուլի հաշվետվությունում նշված էր, որ **backend-ը երբեք չի գործարկվել որպես սերվեր**, և integration թեստերը չեն աշխատեցվել։ Այս անգամ ամբողջ stack-ը գործարկվել է իրական միջավայրում.

- PostgreSQL 16 (իրական սերվեր) → `npm run migrate` → `npm run seed:demo` → `create-admin`
- API (`node src/server.js`) + worker (`node src/jobs/worker.js`) + SMTP փորձնական սերվեր
- Frontend-ի production bundle + Chrome (Playwright)՝ 360, 390, 768, 1024, 1180, 1280, 1440, 1920 px լայնություններով

## 2. Արդյունքներ

| Ստուգում | Արդյունք |
|---|---|
| Migrations 0001–0004 + seeds մաքուր բազայի վրա | ✅ |
| Backend unit + integration (auth, cart→order→stock, concurrency, gift cards, payments, permissions/theme, 5+1, bookings) | **53 / 53** ✅ |
| Storefront-ի բոլոր էջերը EN + `/hy`, desktop + mobile՝ առանց console / API սխալի | ✅ |
| Admin-ի 20 էկրանները | **20 / 20** ✅ |
| Գրանցում → մուտք → զամբյուղ → պատվեր (կանխիկ) → «Իմ պատվերները» | ✅ (ուղղումից հետո) |
| Քարտով վճարում (sandbox) → success էջ | ✅ (ուղղումից հետո) |
| Wishlist, որոնում, ֆիլտր, ապրանքի էջ, booking, լաբորատորիայի հայտ, նվեր քարտ → զամբյուղ, պրոֆիլի պահպանում, լեզվի փոխում, ելք | ✅ |
| Admin. Christmas Mode միացում/անջատում (storefront-ը փոխում է թեման), պատվերի կարգավիճակի փոփոխություն, ապրանքի խմբագրման պատուհան | ✅ |
| Նկարի upload (sharp → webp), սխալ ֆայլի մերժում | ✅ |
| E-mail outbox → SMTP (պատվեր, կարգավիճակ, booking, լաբորատորիա, welcome) | ✅ 40 նամակ ուղարկվեց |
| Horizontal overflow 8 լայնությամբ, 32 էջ | ✅ 0 (ուղղումներից հետո) |
| Նոր Playwright e2e suite (`npm run test:e2e`) | **78 pass**, 2 skipped |
| Login rate limit | ✅ աշխատում է (բազմաթիվ մուտքերից հետո `RATE_LIMITED`) |

## 3. Գտնված և ուղղված սխալներ

| # | Խնդիր | Ազդեցություն | Ուղղում |
|---|---|---|---|
| 1 | API-ն session-ի user-ը վերադարձնում էր `first_name / last_name` (snake_case), իսկ frontend-ը կարդում էր `firstName / lastName` | Մուտք գործած հաճախորդի անունը **չէր լրացվում** checkout-ում, booking-ում և լաբորատորիայի ձևում, admin-ի avatar-ը և «Բարև, …» դատարկ էին | `auth/session.service.js`, `auth/auth.service.js`. user-ը այժմ camelCase է (ինչպես մնացած API-ն), `middleware/locale.js` համապատասխանեցված է, auth թեստում ավելացվել է ստուգում |
| 2 | Ձևերը user-ի տվյալները վերցնում էին միայն առաջին render-ի ժամանակ | Եթե էջը բացվում էր նախքան session-ի բեռնումը, դաշտերը մնում էին դատարկ, պատվերը կանգնում էր validation-ի վրա | `hooks/useForm.js`. նոր `useUserPrefill()`, որ լրացնում է միայն դատարկ դաշտերը. կիրառվել է Checkout, Booking, Laboratory էջերում |
| 3 | Sandbox վճարման էջի CSP-ն (`form-action 'self'`) արգելափակում էր վերադարձը խանութ | Քարտով վճարումը dev-ում **չէր ավարտվում** (մնում էր sandbox էջում) | `payments.routes.js`. `form-action`-ում թույլատրված է `PUBLIC_WEB_URL`-ի origin-ը |
| 4 | Transaction-ի մեկ client-ով զուգահեռ query-ներ (`Promise.all`) | pg-ի DeprecationWarning, pg@9-ում կդառնա սխալ | `cart.service.js`. հաջորդական query-ներ |
| 5 | `sharp`-ը բեռնվում էր API-ի մեկնարկին | Ճիշտ native binary չլինելու դեպքում **ամբողջ API-ն չէր գործարկվում** | `media.service.js`. lazy-load, խնդիրը ազդում է միայն upload-ի վրա և ունի հստակ սխալի հաղորդագրություն |
| 6 | Ելքից հետո account էջը նորից հարցում էր անում (401 console-ում) | Console error | `LogoutModal.jsx`. նախ նավիգացիա, հետո logout |
| 7 | Mobile login / register / forgot-password. ձևը 520px ֆիքսված լայնություն, էջը դուրս էր գալիս էկրանից | Mobile-ում դաշտերը կտրված էին | `auth.module.css` |
| 8 | Mobile account (dashboard, orders, bookings). tabs-ը ընդլայնում էր էջը | Horizontal scroll 360–390px-ում | `account.module.css` |
| 9 | Ապրանքի էջ և booking 1024–1366px. ֆիքսված px սյունակներ | Horizontal scroll laptop-ներում | `product.module.css`, `booking.module.css` (Figma-ի համամասնությունները պահպանված են 1440px-ում) |
| 10 | Policy էջեր 1024–1180px | Horizontal scroll | `content.module.css` |

## 4. Ավելացված թեստեր

- `frontend/playwright.config.js` + `frontend/e2e/` — storefront (32 էջ × 2 սարք, overflow և console ստուգում), հաճախորդի ամբողջական flow-եր, admin (բոլոր էկրանները, Christmas Mode)։ `test:e2e` script-ը package.json-ում արդեն կար, բայց spec-եր չկային։
- `frontend/src/utils/format.test.js` — vitest (գումարի և Երևանի ժամային գոտու ֆորմատներ)։ Առաջ `npm test`-ը frontend-ում ձախողվում էր «no tests found»-ով։
- `backend/tests/integration/auth.test.js` — `/auth/me`-ի camelCase դաշտերը։

## 5. Ինչը չի արվել և ինչու

1. **Figma-ի հետ էջ առ էջ համեմատություն.** Figma ֆայլը փակ է, իսկ Figma connector-ը միացված չէ այս սեսիայում, ուստի դիզայնը բացել չհաջողվեց։ Չեմ փոխել դիզայնը «աչքաչափով»՝ Figma-ն չտեսնելով։ Connector-ը միացնելուց հետո հնարավոր է կատարել համեմատությունը։ Նախորդ փուլում homepage-ը համեմատվել էր Figma-ի render-ների հետ. տեսողականորեն ստուգել եմ, որ Regular և Christmas թեմաները ճիշտ են render-վում։
2. **`vite build`.** Ձեր `frontend/node_modules`-ը տեղադրված է Windows-ի համար (esbuild/rollup win32 binary-ներ), իսկ ստուգման միջավայրում npm registry-ն փակ էր, ուստի production bundle-ը կառուցվել է նույն աղբյուրներից esbuild-ով (JSX, CSS Modules, assets, public)։ Ձեր համակարգչում գործարկեք `cd frontend && npm run build`։
3. **Իրական վճարային համակարգեր (Idram, բանկային քարտ)** — կախված են merchant credentials-ից և D24 որոշումից։ Ամբողջ pipeline-ը ստուգված է sandbox provider-ով (նույն callback, signature, state machine)։
4. **SMTP** — ստուգված է փորձնական SMTP սերվերով. իրական ուղարկման համար լրացրեք `SMTP_*` փոփոխականները։
5. **Placeholder բովանդակություն** (տեքստեր, նկարներ, գներ) — սպասում է հաստատված բովանդակությանը (`docs/design/CONTENT-REGISTER.md`)։
6. `frontend/tools/preview/` — նախորդ AI-ի ժամանակավոր preview գործիքներն են (կախված են նրա միջավայրի ուղիներից). նախագծին պետք չեն, կարելի է ջնջել։ `.sync/` և `_to_delete/` պանակները նույնպես ժամանակավոր են։

## 6. Գործարկում (Windows, առանց Docker)

```bash
# PostgreSQL 16 — մեկ անգամ
psql -U postgres -c "CREATE ROLE aop LOGIN CREATEDB PASSWORD 'your-password'"
psql -U postgres -c "CREATE DATABASE aop OWNER aop"

cd backend
copy .env.example .env        # DATABASE_URL=postgres://aop:your-password@localhost:5432/aop
npm install
npm run migrate
npm run seed:demo
npm run create-admin
npm run dev                   # API http://localhost:4000  (docs: /api/docs)
npm run worker                # առանձին տերմինալում՝ e-mail, booking slots, holds

cd ../frontend
npm install
npm run dev                   # http://localhost:5173  (/hy, /admin)
npm run build                 # production build → dist/
```
