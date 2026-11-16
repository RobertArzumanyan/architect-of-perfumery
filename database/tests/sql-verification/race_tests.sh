#!/usr/bin/env bash
# Race verification: N psql sessions fire the same critical statement at the same instant.
# Usage: race_tests.sh <psql connection args...>
set -u
PSQL="psql $* -q -X -t -A"
DB_ARGS="$*"
reset_db() {
  psql $DB_ARGS -q -X -d postgres -c "drop database if exists aop_race" -c "create database aop_race" >/dev/null
  psql $DB_ARGS -q -X -d aop_race -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../schema/SCHEMA-REVISION-2.sql" -f "$(dirname "$0")/fixtures.sql" >/dev/null
}
fire() {  # fire <N> <sql-template>; {i} is replaced by the worker index; prints number of successful sessions
  local n=$1 sql=$2 start ok=0
  start=$(date -u -d '+1.5 seconds' '+%Y-%m-%d %H:%M:%S.%N+00')
  for i in $(seq 1 "$n"); do
    ( s=${sql//\{i\}/$i}; s=${s//\{start\}/$start}
      if $PSQL -d aop_race -v ON_ERROR_STOP=1 -c "$s" >/dev/null 2>/tmp/race_err_$i; then echo ok; else echo fail; fi ) &
  done > /tmp/race_out; wait
  grep -c '^ok$' /tmp/race_out
}
q() { $PSQL -d aop_race -c "$1"; }
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 (expected $3, got $2)"; else echo "FAIL  $1 (expected $3, got $2)"; FAILED=1; fi; }
FAILED=0

# R1: 20 checkouts race for the last unit of variant 1 (on_hand = 1)
reset_db
ok=$(fire 20 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  UPDATE inventory SET reserved = reserved + 1 WHERE variant_id = 1 AND on_hand - reserved >= 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  INSERT INTO inventory_movements (variant_id,delta_on_hand,delta_reserved,reason) VALUES (1,0,1,'reserve');
  PERFORM pg_sleep(0.05); END \$\$;")
check "R1 last-unit oversell: successful reservations" "$ok" 1
check "R1 inventory.reserved" "$(q "select reserved from inventory where variant_id=1")" 1

# R2: 10 single-person bookings race for a slot with capacity 3
reset_db
ok=$(fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  UPDATE booking_slots SET booked = booked + 1 WHERE id = 1 AND NOT is_blocked AND booked + 1 <= capacity;
  IF NOT FOUND THEN RAISE EXCEPTION 'SLOT_FULL'; END IF;
  INSERT INTO bookings (ref,idempotency_key,slot_id,first_name,last_name,phone,email,participants,locale)
  VALUES ('B{i}',gen_random_uuid(),1,'A','B','0','x@test.local',1,'en'); END \$\$;")
check "R2 booking capacity 3: successful bookings" "$ok" 3
check "R2 participants stored = slot.booked" "$(q "select (select sum(participants) from bookings where slot_id=1)=(select booked from booking_slots where id=1)")" t

# R3: 10 two-person bookings race for capacity 3 (only one fits)
reset_db
ok=$(fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  UPDATE booking_slots SET booked = booked + 2 WHERE id = 1 AND NOT is_blocked AND booked + 2 <= capacity;
  IF NOT FOUND THEN RAISE EXCEPTION 'SLOT_FULL'; END IF;
  INSERT INTO bookings (ref,idempotency_key,slot_id,first_name,last_name,phone,email,participants,locale)
  VALUES ('B{i}',gen_random_uuid(),1,'A','B','0','x@test.local',2,'en'); END \$\$;")
check "R3 group bookings, capacity 3, size 2: successful bookings" "$ok" 1

# R4: the same payment callback delivered 10 times concurrently
reset_db
fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  INSERT INTO payment_events (provider,provider_event_id,payment_id,event_type,signature_valid,payload_redacted,payload_sha256)
  VALUES ('card_gateway','TX-1:paid',1,'paid',true,'{\"status\":\"paid\"}','h') ON CONFLICT (provider,provider_event_id) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;   -- duplicate: acknowledge, do nothing
  UPDATE payments SET status='paid', paid_at=now() WHERE id=1 AND status IN ('created','pending');
  IF NOT FOUND THEN RETURN; END IF;   -- already final
  UPDATE orders SET payment_status='paid', status='received' WHERE id=1 AND status='pending_payment';
  INSERT INTO order_status_history (order_id,from_status,to_status,source) VALUES (1,'pending_payment','received','payment_callback');
  INSERT INTO email_outbox (dedupe_key,to_email,template_key,locale,payload) VALUES ('order_confirmation:1','a@test.local','order_confirmation','en','{}');
  END \$\$;" >/dev/null
check "R4 duplicate callbacks: stored events" "$(q "select count(*) from payment_events")" 1
check "R4 duplicate callbacks: status transitions" "$(q "select count(*) from order_status_history")" 1
check "R4 duplicate callbacks: confirmation emails queued" "$(q "select count(*) from email_outbox")" 1

# R5: out-of-order callback ('failed' arriving after 'paid') must not downgrade
q "DO \$\$ BEGIN
  INSERT INTO payment_events (provider,provider_event_id,payment_id,event_type,signature_valid,payload_redacted,payload_sha256)
  VALUES ('card_gateway','TX-1:failed',1,'failed',true,'{\"status\":\"failed\"}','h2') ON CONFLICT DO NOTHING;
  UPDATE payments SET status='failed' WHERE id=1 AND status IN ('created','pending'); END \$\$;" >/dev/null
check "R5 late 'failed' after 'paid': payment status" "$(q "select status from payments where id=1")" paid

# R6: gift card (balance 10 000) held by 10 orders of 6 000 at once
reset_db
ok=$(fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  UPDATE gift_cards SET balance_amd = balance_amd - 6000 WHERE id = 1 AND status='active' AND balance_amd >= 6000;
  IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO gift_card_transactions (gift_card_id,delta_amd,reason) VALUES (1,-6000,'hold'); END \$\$;")
check "R6 gift-card double spend: successful holds" "$ok" 1
check "R6 balance = initial + ledger" "$(q "select g.balance_amd = g.initial_amd + coalesce(sum(t.delta_amd),0) from gift_cards g left join gift_card_transactions t on t.gift_card_id=g.id where g.id=1 group by g.id")" t

# R7: promo code limited to 3 uses, 10 orders apply it at once
reset_db
ok=$(fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  UPDATE promo_codes SET times_used = times_used + 1 WHERE code='XMAS' AND is_active AND (usage_limit IS NULL OR times_used < usage_limit);
  IF NOT FOUND THEN RAISE EXCEPTION 'PROMO_EXHAUSTED'; END IF; END \$\$;")
check "R7 promo code usage limit 3: successful uses" "$ok" 3

# R8: 20 orders each reserve variants {2,3}, half list them in reverse order; locks taken in ascending variant_id
reset_db
q "update inventory set on_hand = 100 where variant_id in (2,3)" >/dev/null
ok=$(fire 20 "DO \$\$ DECLARE v BIGINT; BEGIN PERFORM pg_sleep_until('{start}');
  FOR v IN SELECT x FROM unnest(CASE WHEN {i} % 2 = 0 THEN ARRAY[3,2] ELSE ARRAY[2,3] END) x ORDER BY x LOOP
    UPDATE inventory SET reserved = reserved + 1 WHERE variant_id = v AND on_hand - reserved >= 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
    PERFORM pg_sleep(0.01);
  END LOOP; END \$\$;")
check "R8 multi-line reservations without deadlock" "$ok" 20
check "R8 deadlock errors" "$(cat /tmp/race_err_* 2>/dev/null | grep -c deadlock)" 0

# R9: 5 expiry workers release 50 expired holds concurrently (SKIP LOCKED): each released exactly once
reset_db
q "update inventory set on_hand=100, reserved=50 where variant_id=2;
   insert into orders (checkout_idempotency_key,email,locale,payment_method,subtotal_amd,total_amd,pricing_snapshot,theme_at_purchase,reservation_expires_at)
     select gen_random_uuid(),'a@test.local','en','card',0,0,'{}','regular', now()-interval '1 minute' from generate_series(1,50);
   insert into inventory_reservations (order_id,variant_id,quantity,is_promo_gift,status,expires_at)
     select id,2,1,false,'held',now()-interval '1 minute' from orders where id > 1" >/dev/null
fire 5 "DO \$\$ DECLARE r RECORD; BEGIN PERFORM pg_sleep_until('{start}');
  FOR r IN SELECT id, variant_id, quantity FROM inventory_reservations
           WHERE status='held' AND expires_at < now() ORDER BY variant_id, id FOR UPDATE SKIP LOCKED LOOP
    UPDATE inventory_reservations SET status='released', resolved_at=now() WHERE id=r.id;
    UPDATE inventory SET reserved = reserved - r.quantity WHERE variant_id = r.variant_id;
  END LOOP; END \$\$;" >/dev/null
check "R9 expired holds released" "$(q "select count(*) from inventory_reservations where status='released'")" 50
check "R9 inventory.reserved after release" "$(q "select reserved from inventory where variant_id=2")" 0

# R10: the same checkout submitted 10 times with one idempotency key creates one order
reset_db
fire 10 "DO \$\$ BEGIN PERFORM pg_sleep_until('{start}');
  INSERT INTO orders (checkout_idempotency_key,email,locale,payment_method,subtotal_amd,total_amd,pricing_snapshot,theme_at_purchase)
  VALUES ('11111111-1111-1111-1111-111111111111','a@test.local','en','cod',30000,30000,'{}','regular')
  ON CONFLICT (checkout_idempotency_key) DO NOTHING; END \$\$;" >/dev/null
check "R10 double-submitted checkout: orders created" "$(q "select count(*) from orders where checkout_idempotency_key='11111111-1111-1111-1111-111111111111'")" 1

# R11: valid rows are accepted (positive control)
reset_db
q "insert into gift_card_designs (key) values ('green');
   insert into order_items (order_id,item_type,name_snapshot,quantity,unit_price_amd,line_total_amd) values (1,'gift_card','Gift card',1,25000,25000);
   insert into order_gift_card_lines (order_item_id,design_id,amount_amd,recipient_name,recipient_email) values (currval(pg_get_serial_sequence('order_items','id')),1,25000,'R','r@test.local');
   insert into order_items (order_id,item_type,variant_id,volume_ml,name_snapshot,quantity,unit_price_amd,discount_amd,line_total_amd,is_promo_gift,promotion_id,promo_group_index)
     values (1,'product',3,50,'Perfume 02',1,25000,25000,0,true,1,1)" >/dev/null 2>/tmp/r11 && r=ok || r="$(cat /tmp/r11)"
check "R11 gift-card purchase line + free gift line accepted" "$r" ok

psql $DB_ARGS -q -X -d postgres -c "drop database if exists aop_race" >/dev/null
exit $FAILED
