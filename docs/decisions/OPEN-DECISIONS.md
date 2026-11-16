# Open decisions (owner approval required)

None of these were decided on the owner's behalf. Where the code needs a value to run, it uses the **proposal** stored in the `business_rules` table with `approved = false`. The admin can see the proposals in A7 Settings and change or approve them there.

## D01–D35 (from Phase 2, unchanged)

| # | Area | Question |
|---|---|---|
| D01 | Launch | Keep placeholder products visible until you replace them, or hide anything flagged `is_placeholder` once "Launch mode" is on? |
| D02 | 5+1 | Which perfume is auto-added as the gift: (a) a copy of the lowest-priced eligible item in the cart, (b) admin-designated gift product(s), (c) the lowest-priced item of each group of five? Which volume? |
| D03 | 5+1 | Count eligible **units** (2 × the same perfume = 2) or **distinct products**? |
| D04 | 5+1 | Can promo codes stack with 5+1? If so, are they applied to paid lines only? |
| D05 | 5+1 | If the gift perfume is out of stock: substitute the next eligible item, or show a notice and give no gift? |
| D06 | 5+1 | Returns: if paid items from a 5+1 order are returned, is the gift returned too, or is its price deducted from the refund? |
| D07 | Orders | Refund policy and who can issue refunds |
| D08 | Orders | Order statuses: Figma shows "Մուտքագրված" (Received) and "Առաքված" (Shipped). Confirm the full list (e.g. Received → Confirmed → Shipped → Delivered / Cancelled / Refunded) |
| D09 | Delivery | Zones, prices, free-delivery threshold, delivery times, pickup address and hours, courier |
| D10 | Christmas | Are the 4 Christmas gift-wrap designs selectable at checkout and priced? Is wrapping really free during Christmas (Holiday Bar text)? Are Christmas gift-card designs only for sale while Christmas Mode is on? |
| D11 | 5+1 copy | Final banner text EN/HY for the locked and unlocked states and the promotion terms |
| D12 | Christmas | The "2+1 նվեր" card in Holiday Offers conflicts with 5+1. Change its text to 5+1, link it to the campaign, or keep it as a separate offer? |
| D13 | Booking | Bookable services, opening hours, slot length, capacity, participants limit, lead time, cancellation window, and whether visits are paid or prepaid |
| D14 | Laboratory | Does a lab request create a booking automatically, or does staff confirm it manually? |
| D15 | Scent passport | Who creates passports (automatically on registration or first visit, or staff in admin)? How is the passport number assigned? |
| D16 | Gift cards | Allowed amounts (Figma shows 10/25/50/100k + "Other": min/max?), expiry, delivery (email to recipient on the send date?), can they buy gift cards, partial use |
| D17 | Reviews | Can customers write reviews (verified purchase only?) with moderation, or are reviews admin-entered? |
| D18 | Legal | Final texts for all 6 policies plus company details (legal name, tax ID, address) for the footer and receipts |
| D19 | Accounts | Password policy, email verification required?, guest checkout allowed? |
| D20 | Responsive | No tablet frames in Figma: OK to interpolate between the 390 and 1440 layouts? |
| D21 | Language | Approve the EN translation sheet (generated in M2) |
| D22 | Language | Approve the selector placement and style (mockups in M2) |
| D23 | Roles | Confirm the Editor permissions in H, and whether more roles are needed |
| D24 | Payments | Bank/gateway choice; embedded card fields vs redirect |
| D25 | Payments | COD rules (fees, limits, pickup) |
| D26 | Fiscal | e-HDM receipt integration required? |
| D27 | Countdown | Holiday Bar countdown target date/time (31 Dec 2026 23:59 Yerevan?) |
| D28 | Brand | Font files and licences for the Figma typefaces; the real AOP product photos (when ready) |
| D29 | Gift cards | Can one order mix gift cards and perfumes, or must gift cards be bought separately? (The schema supports both.) |
| D30 | Gift cards | Confirm: gift-card purchases don't count toward 5+1, can't use promo codes, and can't be paid with another gift card. (Proposal, not decided.) |
| D31 | Inventory | Stock is held only from order creation, not at add-to-cart (proposal). Hold time for unpaid card/Idram orders (proposal: 30 min)? After a failed payment, keep the hold for a retry or release immediately? |
| D32 | 5+1 | Allow only one enabled 5+1 campaign at a time (enforced by the DB, proposal), or several with a priority order? |
| D33 | Data retention | How long to keep payment events, anonymised customer data and audit logs (accountant / legal input); is account self-deletion offered? |
| D34 | Hosting and backups | Hosting provider, managed PostgreSQL or not, backup retention, acceptable data-loss window (RPO) and restore time (RTO) |
| D35 | Late payments | If payment succeeds after the hold expired and the stock was sold: automatic refund, manual refund, or fulfil when restocked? |

## D36–D39 (new in Phase 3)

| # | Area | Question | What the build does now (proposal) |
|---|---|---|---|
| D36 | Typography | The Figma Design System labels name *Noto Serif Armenian / Noto Sans Armenian*, but every text layer is set in **Handjet** (ELGR 1, ELSH 2). Which one is intended? | **Resolved (2026-11-14, client request):** Handjet dropped. Text uses Noto Sans Armenian, headings can use Noto Serif Armenian (`--font-serif`); both are bundled locally under SIL OFL 1.1 (`frontend/src/assets/fonts/`). |
| D37 | Checkout | (a) Figma 42 has no e-mail field, but an order needs an e-mail for its confirmation. (b) On 44 "Choose another method", should switching to cash on delivery be allowed? (c) Is there an entry point to the full cart page (41) besides the drawer? | (a) An e-mail field is shown **for guests only**. (b) Only Idram ↔ card are offered. (c) The drawer has a small "View cart" link. |
| D38 | Booking | Figma 15–18 does not draw the contact-details step (name, phone, e-mail, participants) between choosing the time and the confirmation. The page-title subtitles ("Դատարկ վիճակ", "Շատ զբաղված ամիս", "Ընտրված օր և ժամ") read as designer state labels. | The details step reuses the booking panel and form styles. The state labels are **not** shown to customers; the titles are. |
| D39 | Gift cards / product | The "Burgundy" Christmas gift-card design is not drawn in Figma. The product page's second attribute pill ("Կանաչ", green) has no matching catalogue attribute. | The burgundy card uses the wine colour token. The "Կանաչ" pill is not rendered until an attribute is defined. |

## Design notes (not decisions, but faithful-to-Figma choices worth knowing)

- **Christmas card fields** (42): the bank-card number, expiry and CVV inputs drawn in Figma are not built, because card data must stay on the bank's page (Phase 2 §I.2, D24). "Bank card" shows a short secure-payment note instead.
- **Regular homepage, section 09**: the sand band starts at x = 109 px, and the next section overlaps its last 61 px. This is reproduced as drawn; please confirm it is intentional.
- **Christmas decor** (tree, garlands, baubles, snow, gift boxes, wraps) is rendered 1:1 from the Figma frames as background plates. All text, buttons and products stay live HTML.
