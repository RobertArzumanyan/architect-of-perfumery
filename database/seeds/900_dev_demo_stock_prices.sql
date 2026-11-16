-- DEVELOPMENT / DEMO ONLY — never run in production (seed.js refuses it when NODE_ENV=production).
-- The Figma placeholder perfumes have no approved prices or stock (owner decisions), so on a fresh database
-- nothing can be bought. This file gives the PLACEHOLDER variants demo values so cart, checkout, payments,
-- 5+1 and stock can be exercised end to end. Values are clearly fake and only touch rows still at 0.
UPDATE product_variants v SET price_amd = CASE v.volume_ml WHEN 30 THEN 18000 WHEN 50 THEN 26000 ELSE 42000 END
  FROM products p WHERE p.id = v.product_id AND p.is_placeholder AND v.price_amd = 0;
UPDATE inventory i SET on_hand = 20
  FROM product_variants v JOIN products p ON p.id = v.product_id
 WHERE v.id = i.variant_id AND p.is_placeholder AND i.on_hand = 0 AND i.reserved = 0;

-- Demo "Buy 5, get 1" promotion (Phase 1 decision 1) on every placeholder perfume, so the banner and the
-- automatic gift can be tried. Copy follows the Figma 12 banner pattern; the real promotion is created in A15.
INSERT INTO promotions (name, is_enabled, starts_at, ends_at, buy_qty, get_qty)
SELECT 'DEMO 5+1 (development)', true, now() - interval '1 day', now() + interval '90 days', 5, 1
 WHERE NOT EXISTS (SELECT 1 FROM promotions WHERE name = 'DEMO 5+1 (development)');
INSERT INTO promotion_translations (promotion_id, locale, title, terms_text)
SELECT p.id, v.locale::locale_code, v.title, v.terms FROM promotions p,
  (VALUES ('hy', 'Գնեք 5 օծանելիք՝ ստացեք նվեր', 'Առաջարկի պայմանները՝ ժամանակավոր տեքստ։'),
          ('en', 'Buy 5 perfumes, get a gift', 'Offer terms: temporary text.')) AS v(locale, title, terms)
 WHERE p.name = 'DEMO 5+1 (development)' ON CONFLICT DO NOTHING;
INSERT INTO promotion_eligible_products (promotion_id, product_id)
SELECT pr.id, p.id FROM promotions pr, products p
 WHERE pr.name = 'DEMO 5+1 (development)' AND p.is_placeholder ON CONFLICT DO NOTHING;

-- Card payments in development go through the sandbox provider (PAYMENT_SANDBOX_ENABLED=true); enable the method.
UPDATE payment_settings SET is_enabled = true WHERE provider = 'card_gateway';
