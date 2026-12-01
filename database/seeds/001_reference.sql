-- 001 Reference data. Idempotent (safe to re-run). Required in every environment.
-- Everything marked PROPOSAL is a Phase 2 default awaiting the owner's decision (business_rules.approved = false).

-- ---------- Permissions & roles (Phase 2 §H; Figma A5 shows Administrator + Editor) ----------
INSERT INTO permissions (key) VALUES
 ('dashboard.view'),('analytics.view'),('orders.manage'),('products.manage'),('catalog.manage'),('inventory.manage'),
 ('customers.view'),('customers.manage'),('passports.manage'),('bookings.manage'),('giftcards.manage'),
 ('promotions.manage'),('content.manage'),('theme.toggle'),('notifications.manage'),('settings.manage'),
 ('payments.manage'),('payments.view'),('delivery.manage'),('users.manage'),('site_editor.manage'),
 ('legal.manage'),('legal.publish')
ON CONFLICT (key) DO NOTHING;

INSERT INTO roles (key, name, is_system) VALUES ('administrator','Administrator',true), ('editor','Editor',true)
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'administrator'
ON CONFLICT DO NOTHING;

-- Editor = PROPOSAL from Phase 2 §H (D23). theme.toggle intentionally NOT granted until decided.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN
 ('dashboard.view','analytics.view','products.manage','catalog.manage','inventory.manage','passports.manage',
  'bookings.manage','content.manage','notifications.manage')
WHERE r.key = 'editor'
ON CONFLICT DO NOTHING;

-- ---------- Open business decisions as data (ADR-001 §4) ----------
INSERT INTO business_rules (key, value, decision_id, description) VALUES
 ('catalog.hide_placeholders_in_launch_mode', 'true', 'D01', 'When launch mode is on, products/collections flagged as placeholders are hidden from the storefront.'),
 ('returns.promo_gift_handling', '"manual_review"', 'D06', 'What happens to the free gift when paid items of a 5+1 order are returned.'),
 ('orders.admin_transitions', '{"received":["confirmed","shipped","cancelled"],"confirmed":["shipped","cancelled"],"shipped":["delivered"],"delivered":["refunded"],"needs_attention":["received","refunded","cancelled"]}', 'D08',
  'Order statuses admins may move to. Figma 73 tracker: Received → Preparing (confirmed) → In delivery (shipped) → Delivered.'),
 ('giftwrap.charge_per', '"unit"', 'D10', 'Gift-wrap price is charged per unit or per order line.'),
 ('giftcards.amount_presets', '[10000,25000,50000,100000]', 'D16', 'Gift-card amount buttons (values from Figma 22).'),
 ('giftcards.custom_amount_min', '10000', 'D16', '"Other" amount minimum (proposal: smallest preset).'),
 ('giftcards.custom_amount_max', '100000', 'D16', '"Other" amount maximum (proposal: largest preset).'),
 ('giftcards.expiry_months', 'null', 'D16', 'Gift-card validity in months; null = no expiry.'),
 ('reviews.customer_submission_enabled', 'false', 'D17', 'Whether customers can submit product reviews.'),
 ('auth.password_min_length', '8', 'D19', 'Minimum password length.'),
 ('auth.guest_checkout_enabled', 'true', 'D19', 'Whether checkout is allowed without an account.'),
 ('cod.max_order_amd', 'null', 'D25', 'Maximum order total for cash on delivery; null = no limit.'),
 ('giftcards.allow_mixed_cart', 'true', 'D29', 'Whether gift cards and perfumes can be in the same order.'),
 ('giftcards.purchases_accept_promo_codes', 'false', 'D30', 'Whether promo codes apply to gift-card purchases.'),
 ('giftcards.purchasable_with_gift_card', 'false', 'D30', 'Whether a gift card can be paid with another gift card.'),
 ('payments.release_hold_on_failure', 'false', 'D31', 'Release stock immediately when an online payment fails (false = keep until the hold expires so the customer can retry).'),
 ('payments.late_payment_policy', '"manual_review"', 'D35', 'Payment arriving after the hold expired and stock is gone: manual_review | auto_refund.')
ON CONFLICT (key) DO NOTHING;

-- ---------- Delivery (Figma 42 / A9). Prices: D09 — 0 until the owner sets them in A9. ----------
INSERT INTO delivery_methods (key, price_amd, free_from_amd, requires_address, sort) VALUES
 ('standard', 0, NULL, true, 1), ('pickup', 0, NULL, false, 2)
ON CONFLICT (key) DO NOTHING;
INSERT INTO delivery_method_translations (delivery_method_id, locale, name)
SELECT d.id, t.locale, t.name FROM delivery_methods d JOIN (VALUES
 ('standard','hy','Ստանդարտ առաքում'), ('standard','en','Standard delivery'),
 ('pickup','hy','Ինքնաառաքում խանութից'), ('pickup','en','Pickup from the store'),
 ('standard','ru','Стандартная доставка'), ('pickup','ru','Самовывоз из магазина')) t(key, locale, name) ON t.key = d.key
ON CONFLICT DO NOTHING;

-- ---------- Payment methods (Figma 42 / A8). Online methods stay disabled until credentials exist. ----------
INSERT INTO payment_settings (provider, is_enabled) VALUES ('cod', true), ('idram', false), ('card_gateway', false)
ON CONFLICT (provider) DO NOTHING;

-- ---------- Gift wrapping (Figma 40 checkbox; Christmas 06c four designs). Prices: D10. ----------
INSERT INTO gift_wrap_options (key, price_amd, theme, sort) VALUES
 ('standard', 0, 'any', 1), ('gold_stars', 0, 'christmas', 2), ('snowflakes', 0, 'christmas', 3), ('fir', 0, 'christmas', 4), ('gold_dots', 0, 'christmas', 5)
ON CONFLICT (key) DO NOTHING;
INSERT INTO gift_wrap_option_translations (gift_wrap_option_id, locale, name)
SELECT g.id, t.locale, t.name FROM gift_wrap_options g JOIN (VALUES
 ('standard','hy','Նվերի փաթեթավորում'), ('standard','en','Gift wrapping'), ('standard','ru','Подарочная упаковка'),
 ('gold_stars','hy','Ոսկե աստղեր'), ('gold_stars','en','Gold stars'), ('gold_stars','ru','Золотые звёзды'),
 ('snowflakes','hy','Ձյան փաթիլներ'), ('snowflakes','en','Snowflakes'), ('snowflakes','ru','Снежинки'),
 ('fir','hy','Եղևնի'), ('fir','en','Fir'), ('fir','ru','Ель'),
 ('gold_dots','hy','Ոսկե կետեր'), ('gold_dots','en','Gold dots'), ('gold_dots','ru','Золотые точки')) t(key, locale, name) ON t.key = g.key
ON CONFLICT DO NOTHING;

-- ---------- Gift-card designs (Figma 22 Regular: Green/Wood/White; Christmas 22 + home 09: Gold/Burgundy/Emerald/Snow) ----------
INSERT INTO gift_card_designs (key, theme, sort) VALUES
 ('green','any',1), ('wood','any',2), ('white','any',3),
 ('gold','christmas',4), ('burgundy','christmas',5), ('emerald','christmas',6), ('snow','christmas',7)
ON CONFLICT (key) DO NOTHING;
INSERT INTO gift_card_design_translations (gift_card_design_id, locale, name)
SELECT d.id, t.locale, t.name FROM gift_card_designs d JOIN (VALUES
 ('green','hy','Կանաչ'),('green','en','Green'), ('wood','hy','Փայտ'),('wood','en','Wood'), ('white','hy','Սպիտակ'),('white','en','White'),
 ('gold','hy','Ոսկե'),('gold','en','Gold'), ('burgundy','hy','Բուրգունդի'),('burgundy','en','Burgundy'),
 ('emerald','hy','Զմրուխտ'),('emerald','en','Emerald'), ('snow','hy','Ձյուն'),('snow','en','Snow')) t(key, locale, name) ON t.key = d.key
ON CONFLICT DO NOTHING;

-- ---------- Taxonomy from the Figma 12-Shop filters ----------
INSERT INTO categories (slug, sort) VALUES ('parfum',1), ('eau-de-parfum',2) ON CONFLICT (slug) DO NOTHING;
INSERT INTO category_translations (category_id, locale, name)
SELECT c.id, t.locale, t.name FROM categories c JOIN (VALUES
 ('parfum','en','Parfum'),('parfum','hy','Parfum'),('eau-de-parfum','en','Eau de Parfum'),('eau-de-parfum','hy','Eau de Parfum')) t(slug, locale, name) ON t.slug = c.slug
ON CONFLICT DO NOTHING;

INSERT INTO scent_families (key, sort) VALUES ('woody',1), ('floral',2), ('citrus',3), ('green',4) ON CONFLICT (key) DO NOTHING;
INSERT INTO scent_family_translations (scent_family_id, locale, name)
SELECT f.id, t.locale, t.name FROM scent_families f JOIN (VALUES
 ('woody','hy','Փայտային'),('woody','en','Woody'), ('floral','hy','Ծաղկային'),('floral','en','Floral'),
 ('citrus','hy','Ցիտրուսային'),('citrus','en','Citrus'), ('green','hy','Կանաչ'),('green','en','Green')) t(key, locale, name) ON t.key = f.key
ON CONFLICT DO NOTHING;

-- Notes: shop filter (Bergamot, Rose, Vetiver) + scent passport (Wood, Citrus, Amber, Musk)
INSERT INTO notes (key) VALUES ('bergamot'),('rose'),('vetiver'),('wood'),('citrus'),('amber'),('musk') ON CONFLICT (key) DO NOTHING;
INSERT INTO note_translations (note_id, locale, name)
SELECT n.id, t.locale, t.name FROM notes n JOIN (VALUES
 ('bergamot','hy','Բերգամոտ'),('bergamot','en','Bergamot'), ('rose','hy','Վարդ'),('rose','en','Rose'),
 ('vetiver','hy','Վետիվեր'),('vetiver','en','Vetiver'), ('wood','hy','Փայտ'),('wood','en','Wood'),
 ('citrus','hy','Ցիտրուս'),('citrus','en','Citrus'), ('amber','hy','Ամբրա'),('amber','en','Amber'),
 ('musk','hy','Մուշկ'),('musk','en','Musk')) t(key, locale, name) ON t.key = n.key
ON CONFLICT DO NOTHING;

-- ---------- Booking (Figma 15–18). PROPOSAL pending D13: 90-min laboratory visits, Mon–Sat, slots 10:00…19:00
-- exactly as drawn in Figma 16/17; capacity 4 participants per slot. ----------
INSERT INTO booking_services (key, duration_min, default_capacity, max_participants) VALUES ('lab_visit', 90, 4, 4)
ON CONFLICT (key) DO NOTHING;
INSERT INTO booking_service_translations (booking_service_id, locale, name)
SELECT s.id, t.locale, t.name FROM booking_services s JOIN (VALUES ('lab_visit','hy','Լաբորատորիա'),('lab_visit','en','Laboratory'),('lab_visit','ru','Посещение парфюмерной лаборатории')) t(key, locale, name) ON t.key = s.key
ON CONFLICT DO NOTHING;
INSERT INTO booking_availability_rules (service_id, weekday, start_time, end_time, slot_minutes)
SELECT s.id, d, '10:00', '20:30', 90 FROM booking_services s CROSS JOIN generate_series(1,6) d
WHERE s.key = 'lab_visit' AND NOT EXISTS (SELECT 1 FROM booking_availability_rules r WHERE r.service_id = s.id);

-- ---------- Notification templates (bodies fall back to backend/src/locales until edited in A6) ----------
INSERT INTO notification_templates (key, channel) VALUES
 ('welcome','email'),('password_reset','email'),('order_confirmation','email'),('order_status','email'),
 ('booking_confirmation','email'),('booking_reminder','email'),('booking_received','email'),('lab_request_received','email'),
 ('gift_card_delivery','email'),('admin_invite','email')
ON CONFLICT (key, channel) DO NOTHING;
