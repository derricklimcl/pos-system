-- Access rule tests. Run: scripts/test-db.sh
\set ON_ERROR_STOP on
set search_path = pos, public;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'owner@jiak88'),
  ('00000000-0000-0000-0000-000000000002', 'device-ss15'),
  ('00000000-0000-0000-0000-000000000003', 'owner@othershop');
insert into brands values ('b-jiak88', 'Jiak88'), ('b-other', 'Other Shop');
insert into merchants (id, brand_id, name, business_type) values
  ('m-ss15', 'b-jiak88', 'Jiak88 SS15', 'fnb'),
  ('m-pj', 'b-jiak88', 'Jiak88 Pandan Jaya', 'fnb'),
  ('m-other', 'b-other', 'Other Shop', 'retail');
insert into members (user_id, brand_id, merchant_id, role) values
  ('00000000-0000-0000-0000-000000000001', 'b-jiak88', null, 'owner'),
  ('00000000-0000-0000-0000-000000000002', 'b-jiak88', 'm-ss15', 'device'),
  ('00000000-0000-0000-0000-000000000003', 'b-other', null, 'owner');
insert into products (id, merchant_id, name, price, track_stock, stock) values
  ('p-coke', 'm-ss15', 'Coke', 300, true, 48), ('p-pj', 'm-pj', 'Teh', 260, false, 0), ('p-o', 'm-other', 'Rice', 2100, true, 10);

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end $$;

-- The till device at SS15
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.check('device sees only its outlet', (select count(*) from merchants) = 1);
select pg_temp.check('device sees only its products', (select array_agg(id) from products) = array['p-coke']);
insert into sales (id, merchant_id, number, created_at, status, subtotal, total, lines, payments, doc, pax)
  values ('s1', 'm-ss15', '261212-0001', now(), 'completed', 600, 600, '[{"productId":"p-coke","qty":2}]', '[]', '{}', 2);
-- uploading the same sale again is harmless
insert into sales (id, merchant_id, number, created_at, status, subtotal, total, lines, payments, doc)
  values ('s1', 'm-ss15', '261212-0001', now(), 'completed', 600, 600, '[{"productId":"p-coke","qty":2}]', '[]', '{}')
  on conflict (id) do nothing;
select pg_temp.check('stock drops when a sale uploads', (select stock from products where id = 'p-coke') = 46);
do $$ begin
  insert into sales (id, merchant_id, number, created_at, status, subtotal, total, lines, payments, doc)
    values ('s-bad', 'm-pj', 'x', now(), 'completed', 1, 1, '[]', '[]', '{}');
  raise exception 'FAILED: device wrote a sale into another outlet';
exception when insufficient_privilege then raise notice 'ok: device cannot write to another outlet';
end $$;
update products set price = 1 where id = 'p-coke';
select pg_temp.check('device cannot change menu prices', (select price from products where id = 'p-coke') = 300);
insert into open_orders (id, merchant_id, table_id, doc) values ('o1', 'm-ss15', 't-5', '{}');
do $$ begin
  insert into open_orders (id, merchant_id, table_id, doc) values ('o2', 'm-ss15', 't-5', '{}');
  raise exception 'FAILED: two open orders on one table';
exception when unique_violation then raise notice 'ok: one open order per table';
end $$;
update sales set status = 'voided' where id = 's1';
select pg_temp.check('void puts stock back', (select stock from products where id = 'p-coke') = 48);

-- The Jiak88 owner
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.check('owner sees both outlets', (select count(*) from merchants) = 2);
update products set price = 280 where id = 'p-pj';
select pg_temp.check('owner can change prices', (select price from products where id = 'p-pj') = 280);
insert into sales (id, merchant_id, number, created_at, status, subtotal, total, lines, payments, doc, pax)
  values ('s2', 'm-pj', '261212-0001', now(), 'completed', 1000, 1000, '[]', '[]', '{}', 4);
select pg_temp.check('owner view adds up per outlet', (select count(*) from daily_outlet_sales where net = 1000 and pax = 4) = 1);
select pg_temp.check('voided sale not in owner view', (select count(*) from daily_outlet_sales where merchant_id = 'm-ss15') = 0);

-- Another business's owner
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select pg_temp.check('other business sees none of Jiak88', (select count(*) from merchants where brand_id = 'b-jiak88') = 0
  and (select count(*) from sales) = 0 and (select count(*) from products where merchant_id <> 'm-other') = 0);

-- Not signed in
reset request.jwt.claim.sub;
set role anon;
do $$ begin
  perform count(*) from pos.products;
  raise exception 'FAILED: visitor reached the pos section';
exception when insufficient_privilege then raise notice 'ok: visitors cannot reach the pos section at all';
end $$;
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000004', 'new@shop');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select create_brand('b-new', 'New Shop');
insert into merchants (id, brand_id, name, business_type) values ('m-new', 'b-new', 'New Shop', 'retail');
select pg_temp.check('a new owner can set up their brand and outlet', (select count(*) from merchants) = 1);
do $$ begin
  perform create_brand('b-jiak88', 'Hijack');
  raise exception 'FAILED: took over another brand';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: cannot take over another brand';
end $$;
reset role;
\echo ALL ACCESS TESTS PASSED (with sign-up)
