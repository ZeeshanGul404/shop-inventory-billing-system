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
  name text not null check (char_length(btrim(name)) between 1 and 80),
  category text,
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  sale_price numeric(12, 2) not null check (sale_price > 0),
  stock int not null default 0 check (stock >= 0),
  unit text not null default 'piece',
  low_stock_limit int not null default 5 check (low_stock_limit >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One product name per shop (case-insensitive), so billing/khata
-- dropdowns never show confusing duplicates. NOTE: if adding these
-- indexes to an existing database, delete duplicate rows first.
create unique index products_shop_name_unique
  on public.products (shop_id, lower(btrim(name)));

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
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
  client_ref uuid, -- idempotency key of the checkout attempt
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
  note text check (char_length(coalesce(note, '')) <= 500),
  client_ref uuid, -- idempotency key of the payment attempt
  created_at timestamptz not null default now()
);

create unique index sales_client_ref_unique
  on public.sales (client_ref) where client_ref is not null;
create unique index udhaar_payments_client_ref_unique
  on public.udhaar_payments (client_ref) where client_ref is not null;

-- ---------- Atomic sale (RPC) ----------
-- One function call = insert sale + items + decrement stock, all or
-- nothing. If any product does not have enough stock, it raises an
-- error and nothing is saved. Called from lib/ShopContext.tsx.
-- p_client_ref is the checkout attempt's idempotency key: retrying
-- the same attempt (e.g. network dropped after commit) returns the
-- existing sale instead of creating a duplicate bill.

create or replace function public.complete_sale(
  p_shop_id uuid,
  p_customer_id uuid,
  p_items jsonb,               -- [{"product_id": "...", "quantity": 2}, ...]
  p_discount numeric default 0,
  p_payment_type text default 'cash',
  p_cash_received numeric default null,
  p_sold_by text default 'cashier',
  p_client_ref uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_sale_id uuid;
  v_subtotal numeric := 0;
  v_total numeric;
  v_item jsonb;
  v_line record;
  v_product public.products%rowtype;
begin
  -- Idempotent retry: this checkout attempt already saved.
  if p_client_ref is not null then
    select id into v_existing_id
      from public.sales where client_ref = p_client_ref;
    if found then
      return v_existing_id;
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Sale needs at least one item';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'Bill total is too large';
  end if;
  if p_payment_type not in ('cash', 'udhaar') then
    raise exception 'Payment type must be cash or udhaar';
  end if;
  if p_sold_by not in ('admin', 'cashier') then
    raise exception 'Sold by must be admin or cashier';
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
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > 100000000 then
    raise exception 'Bill total is too large';
  end if;
  if p_cash_received is not null
     and (p_cash_received < 0 or p_cash_received > 100000000) then
    raise exception 'Bill total is too large';
  end if;

  -- Validate quantities before any cast: whole numbers, sane bounds.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item ->> 'quantity', '') !~ '^[0-9]+$'
       or (v_item ->> 'quantity')::numeric <= 0
       or (v_item ->> 'quantity')::numeric > 1000000 then
      raise exception 'Quantity must be a whole number above 0';
    end if;
  end loop;

  -- Aggregate duplicate lines per product (stock is checked against
  -- the combined quantity) and lock rows in product-id order, so two
  -- concurrent bills cannot deadlock each other.
  for v_line in
    select (item ->> 'product_id')::uuid as product_id,
           sum((item ->> 'quantity')::int) as quantity
      from jsonb_array_elements(p_items) as item
     group by (item ->> 'product_id')::uuid
     order by (item ->> 'product_id')::uuid
  loop
    select * into v_product
      from public.products
     where id = v_line.product_id
       and shop_id = p_shop_id
     for update;
    if not found then
      raise exception 'Product not found in this shop';
    end if;
    if v_product.stock < v_line.quantity then
      raise exception 'Not enough stock for % (only % left)',
        v_product.name, v_product.stock;
    end if;
    v_subtotal := v_subtotal + v_product.sale_price * v_line.quantity;
  end loop;

  if v_subtotal > 9999999999.99 then
    raise exception 'Bill total is too large';
  end if;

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

  begin
    insert into public.sales (
      shop_id, customer_id, subtotal, discount, total,
      payment_type, cash_received, change_given, sold_by, client_ref
    ) values (
      p_shop_id, p_customer_id, v_subtotal, coalesce(p_discount, 0), v_total,
      p_payment_type,
      case when p_payment_type = 'cash' then p_cash_received else null end,
      case when p_payment_type = 'cash'
           then round(p_cash_received - v_total, 2) else null end,
      p_sold_by, p_client_ref
    )
    returning id into v_sale_id;
  exception when unique_violation then
    -- Same checkout attempt committed concurrently: return that sale,
    -- do not decrement stock a second time.
    select id into v_existing_id
      from public.sales where client_ref = p_client_ref;
    if found then
      return v_existing_id;
    end if;
    raise;
  end;

  -- Save items (aggregated) and decrement stock.
  for v_line in
    select (item ->> 'product_id')::uuid as product_id,
           sum((item ->> 'quantity')::int) as quantity
      from jsonb_array_elements(p_items) as item
     group by (item ->> 'product_id')::uuid
     order by (item ->> 'product_id')::uuid
  loop
    select * into v_product
      from public.products
     where id = v_line.product_id;

    insert into public.sale_items (
      sale_id, product_id, product_name, quantity, price, cost_price, unit
    ) values (
      v_sale_id, v_product.id, v_product.name, v_line.quantity,
      v_product.sale_price, v_product.cost_price, v_product.unit
    );

    update public.products
       set stock = stock - v_line.quantity
     where id = v_product.id;
  end loop;

  return v_sale_id;
end;
$$;

-- ---------- Atomic udhaar payment (RPC) ----------
-- The balance check happens HERE, under a row lock, recomputed from
-- the database — not from whatever a possibly-stale browser tab
-- shows. Two tabs paying the same khata can no longer overpay it
-- into a negative balance. p_client_ref makes retries idempotent.

create or replace function public.record_payment(
  p_shop_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_note text default '',
  p_client_ref uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customers%rowtype;
  v_balance numeric;
  v_payment public.udhaar_payments%rowtype;
begin
  if p_client_ref is not null then
    select * into v_payment
      from public.udhaar_payments where client_ref = p_client_ref;
    if found then
      select coalesce(sum(total), 0) into v_balance
        from public.sales
       where customer_id = v_payment.customer_id
         and payment_type = 'udhaar';
      select v_balance - coalesce(sum(amount), 0) into v_balance
        from public.udhaar_payments
       where customer_id = v_payment.customer_id;
      return jsonb_build_object(
        'payment_id', v_payment.id,
        'customer_id', v_payment.customer_id,
        'amount', v_payment.amount,
        'note', coalesce(v_payment.note, ''),
        'created_at', v_payment.created_at,
        'balance', round(v_balance, 2)
      );
    end if;
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then
    raise exception 'Enter a payment amount above Rs. 0';
  end if;
  if char_length(coalesce(p_note, '')) > 500 then
    raise exception 'Note is too long (500 characters maximum)';
  end if;

  select * into v_customer
    from public.customers
   where id = p_customer_id and shop_id = p_shop_id
   for update;
  if not found then
    raise exception 'Customer not found in this shop';
  end if;

  select coalesce(sum(total), 0) into v_balance
    from public.sales
   where customer_id = p_customer_id and payment_type = 'udhaar';
  select v_balance - coalesce(sum(amount), 0) into v_balance
    from public.udhaar_payments
   where customer_id = p_customer_id;
  v_balance := round(v_balance, 2);

  if v_balance <= 0 then
    raise exception '% has no udhaar balance to pay', v_customer.name;
  end if;
  if round(p_amount, 2) > v_balance then
    raise exception 'Payment is more than the udhaar balance. % owes Rs. %',
      v_customer.name, to_char(v_balance, 'FM9999999990.00');
  end if;

  begin
    insert into public.udhaar_payments (
      shop_id, customer_id, amount, note, client_ref
    ) values (
      p_shop_id, p_customer_id, round(p_amount, 2),
      coalesce(p_note, ''), p_client_ref
    )
    returning * into v_payment;
  exception when unique_violation then
    select * into v_payment
      from public.udhaar_payments where client_ref = p_client_ref;
    if found then
      return jsonb_build_object(
        'payment_id', v_payment.id,
        'customer_id', v_payment.customer_id,
        'amount', v_payment.amount,
        'note', coalesce(v_payment.note, ''),
        'created_at', v_payment.created_at,
        'balance', round(v_balance - v_payment.amount, 2)
      );
    end if;
    raise;
  end;

  return jsonb_build_object(
    'payment_id', v_payment.id,
    'customer_id', v_payment.customer_id,
    'amount', v_payment.amount,
    'note', coalesce(v_payment.note, ''),
    'created_at', v_payment.created_at,
    'balance', round(v_balance - v_payment.amount, 2)
  );
end;
$$;

-- Keep products.updated_at fresh on every update (sales decrementing
-- stock included) so the app can detect stale product edits.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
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

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

grant execute on function public.complete_sale(uuid, uuid, jsonb, numeric, text, numeric, text, uuid)
  to anon, authenticated;
grant execute on function public.record_payment(uuid, uuid, numeric, text, uuid)
  to anon, authenticated;

-- Table grants for the demo policies above (newer Supabase projects do not
-- auto-grant table access; profiles stays locked down).
grant select, insert, update, delete on
  public.shops, public.products, public.customers,
  public.sales, public.sale_items, public.udhaar_payments
  to anon, authenticated;
