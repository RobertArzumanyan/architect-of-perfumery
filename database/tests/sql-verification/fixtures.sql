-- minimal fixtures for constraint and race verification
INSERT INTO users (email, password_hash) VALUES ('a@test.local','x'),('b@test.local','x');
INSERT INTO products (slug, status, is_placeholder) VALUES ('perfume-01','active',true),('perfume-02','active',true);
INSERT INTO product_variants (product_id, volume_ml, sku, price_amd) VALUES
 (1,50,'P01-50',30000),(1,100,'P01-100',45000),(2,50,'P02-50',25000);
INSERT INTO inventory (variant_id, on_hand) VALUES (1,1),(2,10),(3,10);
INSERT INTO promotions (name,is_enabled,starts_at,ends_at) VALUES ('B5G1',true,'2026-12-01','2027-01-10');
INSERT INTO booking_services (key,duration_min,default_capacity,max_participants) VALUES ('lab_visit',60,3,3);
INSERT INTO booking_slots (service_id,starts_at,ends_at,capacity) VALUES (1,'2026-12-20 11:00+04','2026-12-20 12:00+04',3);
INSERT INTO orders (checkout_idempotency_key,email,locale,payment_method,subtotal_amd,total_amd,pricing_snapshot,theme_at_purchase)
 VALUES (gen_random_uuid(),'a@test.local','en','card',30000,30000,'{}','regular');
INSERT INTO payments (order_id,provider,provider_payment_id,amount_amd,status) VALUES (1,'card_gateway','TX-1',30000,'pending');
INSERT INTO gift_cards (code_hash,code_last4,initial_amd,balance_amd) VALUES ('h1','1234',10000,10000);
INSERT INTO promo_codes (code,discount_type,value,usage_limit) VALUES ('XMAS',  'percent',10,3);
