-- POS System: cloud database, in the `pos` section of the Lezeki Ecosystem database (lezeki-pilot).
-- Replaces 20261212000000_init.sql, which built the same tables in `public` of the old Sydney project.
-- That project never held any data (checked 14 Dec 2026), so this is a fresh start, not a data move.
--
-- Shape:
--   brands      a business group, e.g. "Jiak88". Owners see every outlet in their brand.
--   merchants   one outlet / shop / cafe. Everything else belongs to a merchant.
--   members     which signed-in accounts (owners, managers, till devices) can reach which brand or outlet.
--
-- Tills stay local-first: they keep selling offline and upload sales when back online. IDs are created on the
-- device (text), so an upload can be retried safely (upsert on id).
--
-- Money is integer sen. Settings, lines and payments are jsonb, in the same shape the app uses.
--
-- Section rules (see ECOSYSTEM.md): everything here is owned by pos_owner, every table has row level
-- security, and only signed-in accounts (role authenticated) get in. Visitors (anon) get nothing.
-- On Supabase the `pos` section and pos_owner come from reward-wallet database/platform/001_sections.sql.
-- On a plain Postgres (tests) they are created here if missing.

begin;

create schema if not exists pos;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'pos_owner') then
    execute 'set local role pos_owner';
  end if;
end $$;

-- Who is signed in: the account id from the login token Supabase sends with each request.
-- Same value as auth.uid(), read without reaching into Supabase's own auth section.
create or replace function pos.current_user_id() returns uuid
language sql stable set search_path = pg_catalog as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

create table pos.brands (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table pos.merchants (
  id text primary key,
  brand_id text not null references pos.brands(id) on delete cascade,
  name text not null,
  business_type text not null check (business_type in ('retail', 'fnb', 'services')),
  -- Everything else on the Merchant record (tax, payment types, discounts, roles, features, ...).
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index on pos.merchants (brand_id);

-- Access: a member row gives a user a role on a whole brand (merchant_id null) or on one outlet.
-- role: 'owner' and 'manager' use the back office; 'device' is a till tablet signed in for one outlet.
create table pos.members (
  -- The signed-in Supabase account (owner, manager or till tablet). Not a Lezeki customer.
  user_id uuid not null,
  brand_id text not null references pos.brands(id) on delete cascade,
  merchant_id text references pos.merchants(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'device')),
  created_at timestamptz not null default now(),
  unique (user_id, brand_id, merchant_id)
);
create index on pos.members (user_id);

create table pos.categories (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  name text not null,
  color text not null default '#64748b',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table pos.modifier_groups (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  name text not null,
  options jsonb not null default '[]'::jsonb,
  min int not null default 0,
  max int not null default 0,
  updated_at timestamptz not null default now()
);

create table pos.products (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  category_id text references pos.categories(id) on delete set null,
  name text not null,
  sku text not null default '',
  barcode text not null default '',
  price int not null check (price >= 0),
  cost int not null default 0,
  track_stock boolean not null default false,
  stock int not null default 0,
  low_stock_at int not null default 0,
  active boolean not null default true,
  modifier_group_ids text[] not null default '{}',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index on pos.products (merchant_id);

create table pos.dining_tables (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  section text not null,
  name text not null,
  sort int not null default 0
);

-- Staff log in on the till with a PIN. The PIN is kept as a hash; the till checks it locally.
create table pos.staff (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  name text not null,
  pin_hash text not null,
  role text not null,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table pos.sales (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  number text not null,
  created_at timestamptz not null,
  kind text not null default 'sale' check (kind in ('sale', 'refund')),
  status text not null check (status in ('completed', 'voided')),
  cashier_id text,
  cashier_name text,
  order_type text,
  table_no text,
  pax int,
  member_ref text,
  till_id text,
  refund_of text,
  subtotal int not null,
  bill_discount int not null default 0,
  service_charge int not null default 0,
  tax int not null default 0,
  rounding int not null default 0,
  total int not null,
  change int not null default 0,
  lines jsonb not null,
  payments jsonb not null,
  -- The whole Sale record as the till holds it, for anything not broken out above.
  doc jsonb not null,
  uploaded_at timestamptz not null default now(),
  unique (merchant_id, number)
);
create index on pos.sales (merchant_id, created_at);

create table pos.tills (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  opened_at timestamptz not null,
  closed_at timestamptz,
  doc jsonb not null,
  uploaded_at timestamptz not null default now()
);

-- Open table orders are shared live between the tablets in one outlet.
create table pos.open_orders (
  id text primary key,
  merchant_id text not null references pos.merchants(id) on delete cascade,
  table_id text,
  doc jsonb not null,
  -- Soft delete, so other tablets learn that the table was paid or cleared.
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);
create index on pos.open_orders (merchant_id) where not closed;
-- Only one open order per table.
create unique index open_orders_one_per_table on pos.open_orders (merchant_id, table_id) where not closed and table_id is not null;

-- ---------- access rules ----------

create or replace function pos.can_access_merchant(m text) returns boolean
language sql stable security definer set search_path = pos, pg_catalog as $$
  select exists (
    select 1 from members mb join merchants me on me.id = m
    where mb.user_id = pos.current_user_id()
      and mb.brand_id = me.brand_id
      and (mb.merchant_id is null or mb.merchant_id = m)
  )
$$;

create or replace function pos.can_manage_merchant(m text) returns boolean
language sql stable security definer set search_path = pos, pg_catalog as $$
  select exists (
    select 1 from members mb join merchants me on me.id = m
    where mb.user_id = pos.current_user_id()
      and mb.brand_id = me.brand_id
      and (mb.merchant_id is null or mb.merchant_id = m)
      and mb.role in ('owner', 'manager')
  )
$$;

create or replace function pos.is_brand_owner(b text) returns boolean
language sql stable security definer set search_path = pos, pg_catalog as $$
  select exists (select 1 from members where user_id = pos.current_user_id() and brand_id = b and merchant_id is null and role = 'owner')
$$;

alter table pos.brands enable row level security;
alter table pos.merchants enable row level security;
alter table pos.members enable row level security;
alter table pos.categories enable row level security;
alter table pos.modifier_groups enable row level security;
alter table pos.products enable row level security;
alter table pos.dining_tables enable row level security;
alter table pos.staff enable row level security;
alter table pos.sales enable row level security;
alter table pos.tills enable row level security;
alter table pos.open_orders enable row level security;

create policy brands_read on pos.brands for select using (exists (select 1 from pos.members where user_id = pos.current_user_id() and brand_id = id));
create policy brands_owner on pos.brands for update using (pos.is_brand_owner(id));

create policy merchants_read on pos.merchants for select using (pos.can_access_merchant(id));
create policy merchants_update on pos.merchants for update using (pos.can_manage_merchant(id));
create policy merchants_insert on pos.merchants for insert with check (pos.is_brand_owner(brand_id));

create policy members_read on pos.members for select using (user_id = pos.current_user_id() or pos.is_brand_owner(brand_id));
create policy members_owner on pos.members for all using (pos.is_brand_owner(brand_id)) with check (pos.is_brand_owner(brand_id));

-- Menu, tables and staff: everyone with access reads; owners and managers change.
do $$
declare t text;
begin
  foreach t in array array['categories', 'modifier_groups', 'products', 'dining_tables', 'staff'] loop
    execute format('create policy %1$s_read on pos.%1$s for select using (pos.can_access_merchant(merchant_id))', t);
    execute format('create policy %1$s_write on pos.%1$s for all using (pos.can_manage_merchant(merchant_id)) with check (pos.can_manage_merchant(merchant_id))', t);
  end loop;
end $$;

-- Sales and tills: tills upload (insert/update); nobody deletes.
create policy sales_read on pos.sales for select using (pos.can_access_merchant(merchant_id));
create policy sales_insert on pos.sales for insert with check (pos.can_access_merchant(merchant_id));
create policy sales_update on pos.sales for update using (pos.can_access_merchant(merchant_id)) with check (pos.can_access_merchant(merchant_id));
create policy tills_read on pos.tills for select using (pos.can_access_merchant(merchant_id));
create policy tills_insert on pos.tills for insert with check (pos.can_access_merchant(merchant_id));
create policy tills_update on pos.tills for update using (pos.can_access_merchant(merchant_id)) with check (pos.can_access_merchant(merchant_id));
create policy open_orders_all on pos.open_orders for all using (pos.can_access_merchant(merchant_id)) with check (pos.can_access_merchant(merchant_id));

-- Stock goes down as sales upload. Done in the database so two tablets selling at once both count.
create or replace function pos.apply_sale_stock() returns trigger
language plpgsql security definer set search_path = pos, pg_catalog as $$
declare l jsonb;
begin
  if tg_op = 'INSERT' and new.status = 'completed' then
    -- refund lines carry negative qty, so stock goes back up
    for l in select * from jsonb_array_elements(new.lines) loop
      update products set stock = stock - (l->>'qty')::int, updated_at = now()
        where id = l->>'productId' and merchant_id = new.merchant_id and track_stock;
    end loop;
  elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status = 'voided' then
    for l in select * from jsonb_array_elements(new.lines) loop
      update products set stock = stock + (l->>'qty')::int, updated_at = now()
        where id = l->>'productId' and merchant_id = new.merchant_id and track_stock;
    end loop;
  end if;
  return new;
end $$;
create trigger sales_stock after insert or update of status on pos.sales for each row execute function pos.apply_sale_stock();

create or replace function pos.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['merchants', 'categories', 'modifier_groups', 'products', 'staff', 'open_orders'] loop
    execute format('create trigger %1$s_touch before update on pos.%1$s for each row execute function pos.touch_updated_at()', t);
  end loop;
end $$;

-- Owner view: daily totals per outlet, limited by the same access rules.
create or replace view pos.daily_outlet_sales with (security_invoker = true) as
select
  s.merchant_id,
  m.brand_id,
  m.name as merchant_name,
  (s.created_at at time zone 'Asia/Kuala_Lumpur')::date as day,
  count(*) filter (where s.kind = 'sale') as bills,
  coalesce(sum(s.pax) filter (where s.kind = 'sale'), 0) as pax,
  sum(s.total) as net,
  coalesce(sum(s.total) filter (where s.kind = 'refund'), 0) as refunds
from pos.sales s join pos.merchants m on m.id = s.merchant_id
where s.status = 'completed'
group by 1, 2, 3, 4;

-- First sign-up: a new owner creates their brand and becomes its owner in one step.
create or replace function pos.create_brand(brand_id text, brand_name text) returns void
language plpgsql security definer set search_path = pos, pg_catalog as $$
begin
  if pos.current_user_id() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from brands where id = brand_id) then
    if not is_brand_owner(brand_id) then raise exception 'Brand id already taken'; end if;
    return;
  end if;
  insert into brands (id, name) values (brand_id, brand_name);
  insert into members (user_id, brand_id, merchant_id, role) values (pos.current_user_id(), brand_id, null, 'owner');
end $$;

-- ---------- who may use what ----------
-- Signed-in accounts reach the section; row level security above decides which rows. Visitors get nothing.
grant usage on schema pos to authenticated;
revoke all on all tables in schema pos from anon;
grant select, insert, update, delete on all tables in schema pos to authenticated;
revoke execute on all functions in schema pos from public;
grant execute on function pos.current_user_id(), pos.can_access_merchant(text), pos.can_manage_merchant(text),
  pos.is_brand_owner(text), pos.create_brand(text, text) to authenticated;

-- Live updates for shared table orders and menu changes.
reset role;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table pos.open_orders, pos.products;
  end if;
end $$;

commit;
