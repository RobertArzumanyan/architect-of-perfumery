# Phase 1: Figma Analysis. AOP (Architect of Perfumery), Christmas + Regular

File: `petNrGbRVvqOSqx62gDKHB` ("AOP — Christmas + Regular")
Analysed on: 2026-11-12. All four sections on both pages were read through the Figma API: 7,961 text layers, 276 screens and 131 component masters.

## 1. Structure of the file

| Figma page | Section | Contents |
|---|---|---|
| Regular | Regular — Desktop | 69 screens at 1440 px |
| Regular | Regular — Mobile | 69 screens at 390 px |
| Regular | Regular — Components (Desktop / Mobile) | 22 icons, Header, Footer, 4 Page Title variants, 4 Product card variants (desktop); 22 icons, Header, Footer, 5 Page Titles, 2 Product cards (mobile) |
| Christmas | Christmas — Desktop | the same 69 screens at 1440 px |
| Christmas | Christmas — Mobile | the same 69 screens at 390 px |
| Christmas | Christmas — Components (Desktop / Mobile) | the same icons, plus **Holiday Bar** (2 variants on desktop, 1 on mobile), 2 Header variants, Christmas Product cards, Footer, Page Titles |

Both themes have **exactly the same 69 screens** with the same names. Neither theme has a screen the other lacks, which fits the "one site, two themes" architecture well.

## 2. Screens (69 per theme × desktop + mobile)

Storefront: 01 Home · 10 Architect Maison de Parfum · 11 Architect of Perfumery · 12 Shop All Perfumes · 13 Shop with "Gift Unlocked" state · 14 Perfume Laboratory (request form) · 15–17 Booking calendar (empty / busy / date selected) · 18 Booking confirmation · 19 IAAPF · 20 Arsenyan · 21 Scent Passport · 22 Gift Card purchase
Popups: 30 Filter drawer · 31 Quick view · 32 Search · 33 Cart drawer
Commerce: 40 Product page · 41 Cart · 42 Checkout · 43 Payment success · 44 Payment failed
Auth: 50 Login · 51 Register · 52 Forgot password
Policies: 60 Delivery · 61 Purchase · 62 Privacy · 63 Returns & refunds · 64 Terms · 65 Gift card policy
Account (14): 70 Dashboard · 71 Personal info · 72 Orders · 73 Order details · 74 Wishlist · 75 Scent passport · 76 Gift cards · 77 Booking history · 78 Addresses · 79 Notifications · 80 Settings · 81 Password · 82 Logout confirm · 83 Empty states
Admin (22): 90 Dashboard · 91 Sales analytics · 92 Orders · 93 Products · 94 Collections · 95 Categories · 96 Inventory · 97 Customers · 98 Scent passports · 99 Gift cards · A0 Bookings calendar · A1 Booking management · A2 Discounts / Promo codes · A3 Content · A4 Homepage editor · A5 Users & roles · A6 Notifications · A7 Settings · A8 Payment settings · A9 Delivery settings · B0 Edit modal · B1 Admin states (empty, loading, error)
Plus 00 Design System (colours, type, buttons, form controls).

**The design goes well beyond the master prompt's feature list.** It also includes appointment booking, perfume-lab requests, a scent passport, gift-card sales and redemption, promo codes, notifications, users & roles, a CMS for content and the homepage, and sales analytics. Under rule 5 ("if Figma contains a button, it must work"), all of these are in scope.

Homepage section order:
- Regular: Header → Hero → Intro → Maison de Parfum → New Collections → Featured Perfumes → Perfume Laboratory → Custom Scent → Gift Cards → Brand Story → IAAPF & Arsenyan → Footer
- Christmas: **Holiday Bar** → Header → Hero → Intro → Maison → Holiday Collections → Featured "Gifts for New Year" → **06b Holiday Offers** → **06c Gift Wrapping** → Laboratory → Custom Scent → Gift Cards (3 festive card designs: Emerald / Gold / Snow) → Brand Story → IAAPF & Arsenyan → Footer (with a snowy treeline)
- Mobile uses the same order on both themes.

## 3. Regular vs Christmas: what actually changes

| Area | Regular | Christmas |
|---|---|---|
| Palette | ivory/cream background, dark green primary | Emerald `#0F4C3A`, Wine `#6E1423`, Gold `#D4AF5F`, Ivory `#FBF6EA`, Champagne `#EAD9B0` (design-system screen "Ամանորյա թեմա") |
| Global | none | **Holiday Bar** above the header on every storefront screen; garlands and bows hanging under the header on every page; snowy treeline above the footer |
| Hero / page titles | flat cream | dark emerald bokeh photo, baubles, tree, snow, gifts |
| Product cards | neutral background | alternating emerald/wine card backgrounds with snow, plus a "Նվերի համար" ("For a gift") ribbon tag |
| Homepage | — | two extra sections: Holiday Offers (Gift set / **2+1 gift** / Personal scent as a gift) and Gift Wrapping (Gold stars / Snowflakes / Fir / Gold dots) |
| Copy | neutral | festive variants ("Նվիրեք բույր այս Ամանորին", "Your New-Year scent", and so on) |
| Gift card page | — | extra card designs: Gold / Burgundy / Emerald |
| Logo | logo-white / logo-green | logo-gold |
| Admin | — | snowflake decoration in the sidebar, plus an **"Ամանորյա ռեժիմ" (Christmas Mode) toggle in the top bar of every desktop admin screen** |

The Christmas admin top bar already contains the Christmas Mode switch the prompt asks for. The Regular admin screens have no switch, so the plan is to show the same control in the same spot in its "off" state.

Anomaly: the Christmas desktop Home frame contains **two "02 Hero" frames** (nodes `7:1053` and `61:5073`) stacked on top of each other. `61:5073` is the newer one and contains the node in your link, so I'll treat it as the final version unless you say otherwise.

## 4. Assets

| Asset layer | Uses | Status |
|---|---|---|
| Bottle / p1.png, p2.png, p3.png | about 170 per theme (every product card, gallery, cart) | **Third-party branded bottles** (for example a Giorgio Armani "Sì Passione" bottle) reused as stand-ins for every product. They are not AOP products. |
| Bottle / logo-white, logo-green, logo-gold | header, footer, admin | brand logo (stag mark + ARCHITECT); usable |
| Photo / lab.jpg, lab-shelf.jpg | Laboratory, product page | usable |
| Photo / holiday-bokeh, hero-bokeh, bottle-bg, collection-bg, offer-bg, promo-bg, wine-bokeh, cream-bokeh | Christmas only | usable |
| Photo placeholder / IAAPF (1–3), Arsenyan (1–2), ՆԿԱՐ ("photo") | IAAPF, Arsenyan, Home | **Empty placeholders, labelled in the design as "photo goes here"** |
| Garland, Bow, Snow, Snowflake, Star decor | Christmas | vectors; exportable as SVG |
| 22 icons per device | all screens | exportable as SVG |

Fonts are an Armenian display/text pair, plus Latin for the "ARCHITECT" wordmark. The font files and licences have to come from you; Figma doesn't export fonts.

## 5. Content: the most important finding

- **All interface and content text in the file is Armenian.** There is no English version of any screen. The only English is in nav labels such as "Architect Maison de Parfum", in admin sidebar labels (Dashboard, Orders, …) and in filter values like "Eau de Parfum" or "Unisex".
- **Most body copy is literally marked as placeholder**, for example "Ժամանակավոր տեքստ, որը կփոխարինվի բրենդի տեքստով" ("Temporary text, to be replaced with brand text"), "Պայմանները՝ ժամանակավոր տեքստ" ("Terms: temporary text") and "Պատմություն, որը դեռ կգրվի" ("A story yet to be written").
- **Products are placeholders**: "Օծանելիք 01 … 09" ("Perfume 01–09"), "Օծանելիքի անուն" ("Perfume name"), price "00 000 ֏", notes "Նոտա, Նոտա, Նոտա" ("Note, Note, Note"), reviews "Կարծիքի օրինակ / Անուն Ա." ("Sample review / Name A."), collections "Հավաքածու 01/02/03" ("Collection 01/02/03").
- **There is no language switcher in the header or footer.** The only language control is a "Հայերեն" field on 80 Account Settings.

## 6. Promotion already in the design

- **13 Shop: Gift Unlocked** shows a banner reading "Նվերը ձերն է — Զամբյուղում արդեն 2 ապրանք կա։ Ընտրեք ձեր նվերը։" ("The gift is yours. You already have 2 items in your cart. Choose your gift."), with a **"Choose gift"** button. In this mechanic the **customer picks** the gift after **2** items.
- The Christmas Home "Holiday Offers" block includes a **"2+1 gift"** card.
- The master prompt asks for **Buy 5 get the 6th free, granted automatically**. The threshold (2 vs 5) and the method (customer chooses vs automatic) both conflict with the design.

## 7. Interactive elements (summary)

Header: nav (6 items), search, account, wishlist, cart · Shop: search, 3 quick pills (All / New / Bestseller), sort dropdown, 7 filter groups (Collection, Category, Gender, Scent family, Intensity, Key notes, Price range slider), wishlist heart and quick view on each card · Product: gallery thumbs, volume pills (30/50/100 ml), quantity stepper, wishlist, Add to cart, Buy now, gift-wrap checkbox (+price), notes, longevity/intensity meters, similar products, reviews · Cart drawer and cart page: quantity steppers, remove, total, Checkout · Checkout → Payment success / failed · Booking: month calendar with free/busy slots, time selection, Continue, Add to calendar · Laboratory request form · Gift card: design, amount, message, Buy · Account: 14 screens of CRUD forms · Admin: 22 screens with tables, search, status filters, pagination, the "New …" modal (B0) and empty/loading/error states (B1).

## 8. Per-screen inventory (generated from Figma)

| # | Screen | Regular desktop / mobile node | Christmas desktop / mobile node | Height D (Reg → Xmas) | Product cards | Buttons (Armenian labels) |
|---|---|---|---|---|---|---|
| 00 | Design-System | 7:25408 / 7:31619 | 7:2 / 7:16304 | 3375 → 3495 | 9 | Disabled, On dark, Primary, Secondary, Հաստատել |
| 01 | Home | 7:25799 / 7:32117 | 7:1025 / 7:16770 | 7668 → 9632 | 8 | Ամրագրել այցը, Բացահայտել, Ընտրել քարտը |
| 10 | Architect-Maison-de-Parfum | 7:25710 / 7:32037 | 7:331 / 7:16110 | 3988 → 4272 | 0 | Բոլոր օծանելիքները |
| 11 | Architect-of-Perfumery | 7:25978 / 7:32285 | 7:687 / 7:16600 | 3948 → 4232 | 8 |  |
| 12 | Shop-All-Perfumes | 7:26101 / 7:32628 | 7:2027 / 7:17774 | 2848 → 3132 | 18 |  |
| 13 | Shop-Gift-Unlocked | 7:26338 / 7:32764 | 7:2501 / 7:18009 | 2848 → 3132 | 18 | Ընտրել նվերը |
| 14 | Perfume-Laboratory | 7:26577 / 7:32900 | 7:2977 / 7:18244 | 3108 → 3392 | 0 | Ուղարկել հայտը |
| 15 | Booking-Calendar-Empty | 7:26685 / 7:32999 | 7:3287 / 7:18413 | 1728 → 2012 | 0 | Շարունակել |
| 16 | Booking-Calendar-Busy | 7:26821 / 7:33197 | 7:3633 / 7:18690 | 1728 → 2012 | 0 | Շարունակել |
| 17 | Booking-Calendar-Selected | 7:26971 / 7:33333 | 7:3993 / 7:18901 | 1728 → 2012 | 0 | Շարունակել |
| 18 | Booking-Confirmation | 7:27120 / 7:33469 | 7:4352 / 7:19112 | 1728 → 2012 | 0 | Ավելացնել օրացույցում, Վերադառնալ կայք |
| 19 | IAAPF | 7:27191 / 7:33531 | 7:4633 / 7:19249 | 2368 → 2652 | 0 |  |
| 20 | Arsenyan | 7:27257 / 7:33588 | 7:4900 / 7:19375 | 2708 → 2992 | 0 |  |
| 21 | Scent-Passport | 7:27324 / 7:33645 | 7:5169 / 7:19502 | 2408 → 2692 | 8 |  |
| 22 | Gift-Card | 7:27450 / 7:33740 | 7:5508 / 7:19672 | 1888 → 2172 | 0 | Գնել նվեր քարտ |
| 30 | Popup-Filter-Drawer | 7:27540 / 7:33820 | 7:5827 / 7:19846 | 1268 → 1312 | 8 | Կիրառել, Մաքրել |
| 31 | Popup-Quick-View | 7:27691 / 7:33941 | 7:6032 / 7:19991 | 988 → 1032 | 8 | Ավելացնել |
| 32 | Popup-Search | 7:27781 / 7:34002 | 7:6177 / 7:20077 | 988 → 1032 | 8 |  |
| 33 | Popup-Cart-Drawer | 7:27872 / 7:34059 | 7:6326 / 7:20161 | 988 → 1032 | 8 | Անցնել վճարման |
| 40 | Product-Page | 7:28067 / 7:34210 | 7:6479 / 7:20254 | 4068 → 4352 | 8 | Ավելացնել զամբյուղ, Գնել հիմա |
| 41 | Shopping-Cart | 7:27969 / 7:34126 | 7:6896 / 7:20503 | 1628 → 1912 | 0 | Անցնել վճարման, Ընտրել նվերը |
| 42 | Checkout | 7:28264 / 7:34377 | 7:7206 / 7:20664 | 1678 → 1962 | 0 | Վճարել |
| 43 | Payment-Success | 7:28398 / 7:34475 | 7:7542 / 7:20830 | 1308 → 1592 | 0 | Դիտել պատվերը, Վերադառնալ խանութ |
| 44 | Payment-Failed | 7:28453 / 7:34520 | 7:7797 / 7:20943 | 1308 → 1592 | 0 | Ընտրել այլ եղանակ, Կրկին փորձել |
| 50 | Login | 7:28508 / 7:34565 | 7:8052 / 7:21056 | 1348 → 1632 | 0 | Մուտք |
| 51 | Register | 7:28566 / 7:34611 | 7:8310 / 7:21170 | 1348 → 1632 | 0 | Ստեղծել էջ |
| 52 | Forgot-Password | 7:28629 / 7:34662 | 7:8573 / 7:21289 | 1348 → 1632 | 0 | Ուղարկել հղումը |
| 60 | Policy-Delivery | 7:28684 / 7:34706 | 7:8828 / 7:21401 | 1804 → 2088 | 0 |  |
| 61 | Policy-Purchase | 7:28762 / 7:34783 | 7:9116 / 7:21553 | 1804 → 2088 | 0 |  |
| 62 | Policy-Privacy | 7:28841 / 7:34861 | 7:9405 / 7:21706 | 1804 → 2088 | 0 |  |
| 63 | Policy-Returns-Refunds | 7:28920 / 7:34939 | 7:9694 / 7:21859 | 1804 → 2088 | 0 |  |
| 64 | Policy-Terms | 7:29000 / 7:35018 | 7:9984 / 7:22013 | 1804 → 2088 | 0 |  |
| 65 | Policy-Gift-Card | 7:29080 / 7:35097 | 7:10274 / 7:22167 | 1804 → 2088 | 0 |  |
| 70 | Account-Dashboard | 7:29159 / 7:35175 | 7:10563 / 7:22320 | 1598 → 1882 | 0 |  |
| 71 | Account-Personal-Info | 7:29250 / 7:35252 | 7:10864 / 7:22472 | 1598 → 1882 | 0 | Պահպանել |
| 72 | Account-Orders | 7:29330 / 7:35316 | 7:11154 / 7:22611 | 1598 → 1882 | 0 |  |
| 73 | Account-Order-Details | 7:29419 / 7:35389 | 7:11453 / 7:22759 | 1718 → 2002 | 0 |  |
| 74 | Account-Wishlist | 7:29527 / 7:35481 | 7:11773 / 7:22928 | 1598 → 1882 | 6 |  |
| 75 | Account-Scent-Passport | 7:29620 / 7:35568 | 7:12085 / 7:23102 | 1598 → 1882 | 0 | Բացել անձնագիրը |
| 76 | Account-Gift-Cards | 7:29698 / 7:35629 | 7:12373 / 7:23238 | 1598 → 1882 | 0 |  |
| 77 | Account-Booking-History | 7:29786 / 7:35699 | 7:12671 / 7:23383 | 1598 → 1882 | 0 |  |
| 78 | Account-Addresses | 7:29868 / 7:35763 | 7:12963 / 7:23522 | 1598 → 1882 | 0 | Ավելացնել հասցե |
| 79 | Account-Notifications | 7:29943 / 7:35821 | 7:13248 / 7:23655 | 1598 → 1882 | 0 |  |
| 80 | Account-Settings | 7:30024 / 7:35885 | 7:13539 / 7:23794 | 1598 → 1882 | 0 | Ջնջել էջը |
| 81 | Account-Password | 7:30111 / 7:35955 | 7:13836 / 7:23939 | 1598 → 1882 | 0 | Փոխել գաղտնաբառը |
| 82 | Account-Logout-Confirm | 7:30186 / 7:36013 | 7:14121 / 7:24072 | 1598 → 1882 | 0 | Դուրս գալ, Չեղարկել |
| 83 | Account-Empty-States | 7:30283 / 7:36095 | 7:14428 / 7:24229 | 1908 → 2192 | 0 | Ամրագրել, Անցնել խանութ |
| 90 | Admin-Dashboard | 7:30367 / 7:36162 | 7:14722 / 7:24371 | 1060 → 1060 | 0 |  |
| 91 | Admin-Sales-Analytics | 7:30466 / 7:36232 | 7:14825 / 7:24441 | 1060 → 1060 | 0 |  |
| 92 | Admin-Orders | 7:30566 / 7:36297 | 7:14929 / 7:24506 | 1060 → 1060 | 0 | Արտահանել |
| 93 | Admin-Products | 7:30652 / 7:36351 | 7:15019 / 7:24560 | 1060 → 1060 | 0 | Նոր ապրանք |
| 94 | Admin-Collections | 7:30734 / 7:36399 | 7:15105 / 7:24643 | 1060 → 1060 | 0 | Նոր հավաքածու |
| 95 | Admin-Categories | 7:30802 / 7:36434 | 7:15177 / 7:24608 | 1060 → 1060 | 0 | Նոր կատեգորիա |
| 96 | Admin-Inventory | 7:30870 / 7:36469 | 7:15249 / 7:24678 | 1060 → 1060 | 0 | Թարմացնել պաշարը |
| 97 | Admin-Customers | 7:30948 / 7:36517 | 7:15331 / 7:24726 | 1060 → 1060 | 0 |  |
| 98 | Admin-Scent-Passports | 7:31017 / 7:36554 | 7:15404 / 7:24763 | 1060 → 1060 | 0 | Նոր անձնագիր |
| 99 | Admin-Gift-Cards | 7:31088 / 7:36593 | 7:15479 / 7:24802 | 1060 → 1060 | 0 | Նոր քարտ |
| A0 | Admin-Bookings-Calendar | 7:31159 / 7:36632 | 7:15554 / 7:24841 | 1060 → 1060 | 0 | Նոր ամրագրում |
| A1 | Admin-Booking-Management | 7:31297 / 7:36739 | 7:15696 / 7:24948 | 1060 → 1060 | 0 | Նոր ամրագրում |
| A2 | Admin-Promo-Codes | 7:31383 / 7:36793 | 6:2 / 7:25002 | 1060 → 1060 | 0 | Նոր կոդ |
| A3 | Admin-Content | 7:31454 / 7:36832 | 7:16032 / 7:25041 | 1060 → 1060 | 0 | Նոր էջ |
| A4 | Admin-Homepage | 7:31528 / 7:36874 | 7:15861 / 7:25083 | 1060 → 1060 | 0 | Հրապարակել |
| A5 | Admin-Users-Roles | 7:31894 / 7:36937 | 7:15786 / 7:25146 | 1060 → 1060 | 0 | Հրավիրել |
| A6 | Admin-Notifications | 7:31965 / 7:36976 | 7:15956 / 7:25185 | 1060 → 1060 | 0 |  |
| A7 | Admin-Settings | 7:32378 / 7:37016 | 7:17508 / 7:25225 | 1060 → 1060 | 0 | Պահպանել |
| A8 | Admin-Payment-Settings | 7:32435 / 7:37045 | 7:17569 / 7:25254 | 1060 → 1060 | 0 | Պահպանել |
| A9 | Admin-Delivery-Settings | 7:32492 / 7:37074 | 7:17630 / 7:25283 | 1060 → 1060 | 0 | Պահպանել |
| B0 | Admin-Modal-Edit | 7:32548 / 7:37102 | 7:17690 / 7:25311 | 1060 → 1060 | 0 | Չեղարկել, Պահպանել |
| B1 | Admin-States | 7:33122 / 7:37151 | 7:18611 / 7:25360 | 1060 → 1060 | 0 | Ավելացնել |

### Image layers per screen (Regular desktop)
- **00-Design-System**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **01-Home**: Bottle / logo-white.png, Bottle / p1.png, Bottle / p2.png, Bottle / p3.png, Photo / lab-shelf.jpg, Photo / lab.jpg, Photo placeholder / Arsenyan, Photo placeholder / IAAPF
- **10-Architect-Maison-de-Parfum**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png, Photo / lab-shelf.jpg, Photo / lab.jpg
- **11-Architect-of-Perfumery**: Bottle / logo-green.png, Bottle / p1.png, Bottle / p2.png, Bottle / p3.png, Photo / lab-shelf.jpg
- **12-Shop-All-Perfumes**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **13-Shop-Gift-Unlocked**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **14-Perfume-Laboratory**: Bottle / p3.png, Photo / lab-shelf.jpg, Photo / lab.jpg
- **19-IAAPF**: Photo placeholder / IAAPF, Photo placeholder / IAAPF 1, Photo placeholder / IAAPF 2, Photo placeholder / IAAPF 3
- **20-Arsenyan**: Photo placeholder / Arsenyan, Photo placeholder / Arsenyan 2
- **21-Scent-Passport**: Bottle / logo-gold.png, Bottle / p1.png, Bottle / p2.png, Bottle / p3.png, Photo placeholder / ՆԿԱՐ
- **22-Gift-Card**: Bottle / logo-white.png
- **30-Popup-Filter-Drawer**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **31-Popup-Quick-View**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **32-Popup-Search**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **33-Popup-Cart-Drawer**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **40-Product-Page**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png, Photo / lab-shelf.jpg
- **41-Shopping-Cart**: Bottle / p1.png, Bottle / p2.png
- **42-Checkout**: Bottle / p1.png, Bottle / p2.png
- **50-Login**: Photo / lab.jpg
- **51-Register**: Photo / lab.jpg
- **52-Forgot-Password**: Photo / lab.jpg
- **70-Account-Dashboard**: Bottle / logo-gold.png
- **73-Account-Order-Details**: Bottle / p1.png, Bottle / p2.png
- **74-Account-Wishlist**: Bottle / p1.png, Bottle / p2.png, Bottle / p3.png
- **75-Account-Scent-Passport**: Bottle / logo-gold.png
- **90-Admin-Dashboard**: Bottle / logo-white.png
- **91-Admin-Sales-Analytics**: Bottle / logo-white.png
- **92-Admin-Orders**: Bottle / logo-white.png
- **93-Admin-Products**: Bottle / logo-white.png
- **94-Admin-Collections**: Bottle / logo-white.png
- **95-Admin-Categories**: Bottle / logo-white.png
- **96-Admin-Inventory**: Bottle / logo-white.png
- **97-Admin-Customers**: Bottle / logo-white.png
- **98-Admin-Scent-Passports**: Bottle / logo-white.png
- **99-Admin-Gift-Cards**: Bottle / logo-white.png
- **A0-Admin-Bookings-Calendar**: Bottle / logo-white.png
- **A1-Admin-Booking-Management**: Bottle / logo-white.png
- **A2-Admin-Promo-Codes**: Bottle / logo-white.png
- **A3-Admin-Content**: Bottle / logo-white.png
- **A4-Admin-Homepage**: Bottle / logo-white.png
- **A5-Admin-Users-Roles**: Bottle / logo-white.png
- **A6-Admin-Notifications**: Bottle / logo-white.png
- **A7-Admin-Settings**: Bottle / logo-white.png
- **A8-Admin-Payment-Settings**: Bottle / logo-white.png
- **A9-Admin-Delivery-Settings**: Bottle / logo-white.png
- **B0-Admin-Modal-Edit**: Bottle / logo-white.png
- **B1-Admin-States**: Bottle / logo-white.png
