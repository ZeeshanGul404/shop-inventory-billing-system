-- ============================================================
-- Shop Inventory & Billing System — Supabase schema
-- Run this FIRST in the Supabase SQL Editor, then run seed.sql.
--
-- ⚠️ DEMO SECURITY NOTE (read this):
-- The policies at the bottom let the public "anon" key read/write
-- this demo shop's data, so the app works immediately without login.
-- That is fine for learning and portfolio demos with fake data.
-- Before using this for a REAL shop with real customer data, switch
-- to Supabase Auth: give each user a profile row (shop_id + role),
-- and replace the demo policies with per-shop policies, e.g.
--   using (shop_id = (select shop_id from public.profiles
--                     where id = auth.uid()))
-- NEVER put the service_role key in frontend code or .env.local
-- NEXT_PUBLIC_ variables — it bypasses all security.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Tables ----------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  created_at timestamptz not null default now()
);

-- For the future Auth version: one profile per logged-in user.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete set null,
  name text,
  role text not null default 'cashier' check (role in ('admin', 'cashier')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  category text,
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  sale_price numeric(12, 2) not null check (sale_price > 0),
  stock int not null default 0 check (stock >= 0),
  unit text not null default 'piece',
  low_stock_limit int not null default 5 check (low_stock_limit >= 0),
  created_at timestamptz not null default now()
);

-- One product name per shop (case-insensitive), so billing/khata
-- dropdowns never show confusing duplicates. NOTE: if adding these
-- indexes to an existing database, delete duplicate rows first.
create unique index products_shop_name_unique
  on public.products (shop_id, lower(btrim(name)));

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

create unique index customers_shop_name_unique
  on public.customers (shop_id, lower(btrim(name)));

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null default 0 check (total >= 0),
  payment_type text not null default 'cash' check (payment_type in ('cash', 'udhaar')),
  cash_received numeric(12, 2),
  change_given numeric(12, 2),
  sold_by text not null default 'cashier' check (sold_by in ('admin', 'cashier')),
  created_at timestamptz not null default now()
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  -- Snapshots: old receipts stay correct even if the product changes.
  product_name text not null,
  quantity int not null check (quantity > 0),
  price numeric(12, 2) not null check (price >= 0),
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  unit text not null default 'piece'
);

create table public.udhaar_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now()
);

-- ---------- Atomic sale (RPC) ----------
-- One function call = insert sale + items + decrement stock, all or
-- nothing. If any product does not have enough stock, it raises an
-- error and nothing is saved. Called from lib/ShopContext.tsx.

create or replace function public.complete_sale(
  p_shop_id uuid,
  p_customer_id uuid,
  p_items jsonb,               -- [{"product_id": "...", "quantity": 2}, ...]
  p_discount numeric default 0,
  p_payment_type text default 'cash',
  p_cash_received numeric default null,
  p_sold_by text default 'cashier'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_subtotal numeric := 0;
  v_total numeric;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty int;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Sale needs at least one item';
  end if;
  if p_payment_type = 'udhaar' and p_customer_id is null then
    raise exception 'Udhaar sale needs a customer';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers
     where id = p_customer_id and shop_id = p_shop_id
  ) then
    raise exception 'Customer not found in this shop';
  end if;

  -- First pass: check stock and calculate the subtotal from DB prices.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::int;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be above 0';
    end if;
    select * into v_product
      from public.products
     where id = (v_item ->> 'product_id')::uuid
       and shop_id = p_shop_id
     for update;
    if not found then
      raise exception 'Product not found in this shop';
    end if;
    if v_product.stock < v_qty then
      raise exception 'Not enough stock for % (only % left)',
        v_product.name, v_product.stock;
    end if;
    v_subtotal := v_subtotal + v_product.sale_price * v_qty;
  end loop;

  -- Stored discount is capped at the subtotal, same as the app shows.
  p_discount := least(greatest(0, coalesce(p_discount, 0)), v_subtotal);
  v_total := v_subtotal - p_discount;

  if p_payment_type = 'cash' then
    if p_cash_received is null then
      raise exception 'Enter the cash received';
    end if;
    if p_cash_received < v_total then
      raise exception 'Cash received is less than the total';
    end if;
  end if;

  insert into public.sales (
    shop_id, customer_id, subtotal, discount, total,
    payment_type, cash_received, change_given, sold_by
  ) values (
    p_shop_id, p_customer_id, v_subtotal, coalesce(p_discount, 0), v_total,
    p_payment_type,
    case when p_payment_type = 'cash' then p_cash_received else null end,
    case when p_cash_received is null then null
         else greatest(0, p_cash_received - v_total) end,
    p_sold_by
  )
  returning id into v_sale_id;

  -- Second pass: save items and decrement stock.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::int;
    select * into v_product
      from public.products
     where id = (v_item ->> 'product_id')::uuid;

    insert into public.sale_items (
      sale_id, product_id, product_name, quantity, price, cost_price, unit
    ) values (
      v_sale_id, v_product.id, v_product.name, v_qty,
      v_product.sale_price, v_product.cost_price, v_product.unit
    );

    update public.products
       set stock = stock - v_qty
     where id = v_product.id;
  end loop;

  return v_sale_id;
end;
$$;

-- ---------- Row-level security ----------
-- RLS is ON for every table. The demo policies below allow the anon
-- key full access to this demo shop so the app works without login.
-- See the security note at the top before real-world use.

alter table public.shops enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.udhaar_payments enable row level security;

create policy "demo shops" on public.shops
  for all to anon, authenticated using (true) with check (true);
create policy "demo products" on public.products
  for all to anon, authenticated using (true) with check (true);
create policy "demo customers" on public.customers
  for all to anon, authenticated using (true) with check (true);
create policy "demo sales" on public.sales
  for all to anon, authenticated using (true) with check (true);
create policy "demo sale items" on public.sale_items
  for all to anon, authenticated using (true) with check (true);
create policy "demo udhaar payments" on public.udhaar_payments
  for all to anon, authenticated using (true) with check (true);
-- profiles stays locked down (no demo policy): only used after Auth.
create policy "own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

grant execute on function public.complete_sale(uuid, uuid, jsonb, numeric, text, numeric, text)
  to anon, authenticated;

-- Table grants for the demo policies above (newer Supabase projects do not
-- auto-grant table access; profiles stays locked down).
grant select, insert, update, delete on
  public.shops, public.products, public.customers,
  public.sales, public.sale_items, public.udhaar_payments
  to anon, authenticated;
