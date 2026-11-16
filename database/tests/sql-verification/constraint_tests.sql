-- Each block MUST fail; the harness counts expected failures.
\set ON_ERROR_STOP 0
\echo T01 product-wide eligibility twice (partial unique, NULL variant)
INSERT INTO promotion_eligible_products (promotion_id,product_id) VALUES (1,1),(1,1);
\echo T02 same variant eligibility twice
INSERT INTO promotion_eligible_products (promotion_id,product_id,variant_id) VALUES (1,2,3);
INSERT INTO promotion_eligible_products (promotion_id,product_id,variant_id) VALUES (1,2,3);
\echo T03 mixing product-wide with per-volume row for same product
INSERT INTO promotion_eligible_products (promotion_id,product_id) VALUES (1,2);
\echo T04 variant that belongs to a different product
INSERT INTO promotion_eligible_products (promotion_id,product_id,variant_id) VALUES (1,2,1);
\echo T05 duplicate cart line with NULL gift wrap
INSERT INTO carts (user_id,expires_at) VALUES (1, now()+interval '7 days');
INSERT INTO cart_items (cart_id,variant_id,quantity) VALUES (1,1,1),(1,1,2);
\echo T06 gift-card order line carrying a variant
INSERT INTO order_items (order_id,item_type,variant_id,name_snapshot,quantity,unit_price_amd,line_total_amd)
 VALUES (1,'gift_card',1,'Gift card',1,10000,10000);
\echo T07 promo gift line that is not 100% discounted
INSERT INTO order_items (order_id,item_type,variant_id,volume_ml,name_snapshot,quantity,unit_price_amd,discount_amd,line_total_amd,is_promo_gift,promotion_id,promo_group_index)
 VALUES (1,'product',1,50,'Perfume 01',1,30000,0,30000,true,1,1);
\echo T08 gift-card detail row attached to a product line
INSERT INTO order_items (order_id,item_type,variant_id,volume_ml,name_snapshot,quantity,unit_price_amd,line_total_amd)
 VALUES (1,'product',1,50,'Perfume 01',1,30000,30000);
INSERT INTO order_gift_card_lines (order_item_id,design_id,amount_amd,recipient_name,recipient_email)
 SELECT max(id), (SELECT id FROM gift_card_designs LIMIT 1), 10000,'X','x@test.local' FROM order_items;
\echo T09 payment event containing a card number
INSERT INTO payment_events (provider,provider_event_id,event_type,signature_valid,payload_redacted,payload_sha256)
 VALUES ('card_gateway','e1','callback',true,'{"x":"4111111111111111"}','h');
\echo T10 payment event containing a cvv key
INSERT INTO payment_events (provider,provider_event_id,event_type,signature_valid,payload_redacted,payload_sha256)
 VALUES ('card_gateway','e2','callback',true,'{"cvv":"***"}','h');
\echo T11 overlapping enabled campaign
INSERT INTO promotions (name,is_enabled,starts_at,ends_at) VALUES ('dup',true,'2026-12-15','2027-02-01');
\echo T12 overlapping booking slots for one service
INSERT INTO booking_slots (service_id,starts_at,ends_at,capacity) VALUES (1,'2026-12-20 11:30+04','2026-12-20 12:30+04',3);
\echo T13 reserving more than on hand
UPDATE inventory SET reserved = 2 WHERE variant_id = 1;
\echo T14 second site_settings row
INSERT INTO site_settings (id) VALUES (2);
\echo T15 two successful payments for one order
INSERT INTO payments (order_id,provider,provider_payment_id,amount_amd,status) VALUES (1,'card_gateway','TX-A',30000,'paid'),(1,'card_gateway','TX-B',30000,'paid');
\echo T16 order totals that do not add up
INSERT INTO orders (checkout_idempotency_key,email,locale,payment_method,subtotal_amd,total_amd,pricing_snapshot,theme_at_purchase)
 VALUES (gen_random_uuid(),'a@test.local','en','card',30000,1,'{}','regular');
\echo T17 delete a product that has orders (archive instead)
DELETE FROM products WHERE id = 1;
\echo T18 promo code used beyond its limit
UPDATE promo_codes SET times_used = 4 WHERE code = 'XMAS';
