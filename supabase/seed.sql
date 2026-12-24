-- ============================================================
-- Demo kiryana data: 1 shop, 15 products, 5 customers,
-- past sales (cash + udhaar) and udhaar payments.
-- Run AFTER schema.sql in the Supabase SQL Editor.
-- Prices are rough PKR demo values — edit them to match real prices.
-- Safe to run once on a fresh database. Running it again adds a
-- second demo shop, and the app loads the first shop it finds.
-- ============================================================

do $$
declare
  v_shop uuid;
  v_ali uuid;
  v_fatima uuid;
  v_usman uuid;
  v_sale uuid;
begin
  insert into public.shops (name, address, phone)
  values ('Zeeshan General Store', 'Main Bazaar, Pakistan', '0300-0000000')
  returning id into v_shop;

  insert into public.products
    (shop_id, name, category, cost_price, sale_price, stock, unit, low_stock_limit)
  values
    (v_shop, 'Atta 10kg',         'Grocery',   1250, 1400, 25,  'pack',  5),
    (v_shop, 'Cheeni (Sugar) 1kg','Grocery',    160,  185, 60,  'kg',    10),
    (v_shop, 'Chawal (Rice) 5kg', 'Grocery',   1450, 1650, 18,  'pack',  5),
    (v_shop, 'Cooking Oil 1L',    'Grocery',    520,  580, 40,  'litre', 8),
    (v_shop, 'Desi Ghee 1kg',     'Grocery',   1150, 1300, 12,  'kg',    4),
    (v_shop, 'Chai Patti 250g',   'Grocery',    380,  450, 30,  'pack',  6),
    (v_shop, 'Doodh (Milk) 1L',   'Dairy',      190,  220, 35,  'litre', 10),
    (v_shop, 'Anday (Eggs) Dozen','Dairy',      320,  380, 20,  'pack',  5),
    (v_shop, 'Daal Chana 1kg',    'Grocery',    340,  400, 22,  'kg',    5),
    (v_shop, 'Namak 800g',        'Grocery',     60,   80, 50,  'pack',  10),
    (v_shop, 'Surf Excel 500g',   'Household',  260,  310, 28,  'pack',  6),
    (v_shop, 'Sabun (Soap)',      'Household',   90,  120, 45,  'piece', 10),
    (v_shop, 'Shampoo Sachet',    'Household',   25,   40, 100, 'piece', 20),
    (v_shop, 'Coca-Cola 1.5L',    'Drinks',     160,  200, 36,  'litre', 8),
    -- Stock 3 with limit 10 on purpose: low-stock alert shows on day one.
    (v_shop, 'Biscuits Pack',     'Snacks',      70,  100, 3,   'pack',  10);

  insert into public.customers (shop_id, name, phone)
  values (v_shop, 'Ali Raza', '0301-1111111') returning id into v_ali;
  insert into public.customers (shop_id, name, phone)
  values (v_shop, 'Fatima Khan', '0302-2222222') returning id into v_fatima;
  insert into public.customers (shop_id, name, phone)
  values (v_shop, 'Usman Tariq', '0303-3333333') returning id into v_usman;
  insert into public.customers (shop_id, name, phone) values
    (v_shop, 'Ayesha Malik', '0304-4444444'),
    (v_shop, 'Bilal Ahmed',  '0305-5555555');

  -- Helper pattern below: insert a sale, then its items by product name.
  -- (Stock is NOT decremented for these past sales — the stock numbers
  -- above already reflect "what is on the shelf now".)

  -- Today: cash sale, Doodh x2 + Anday + Sabun = Rs. 940
  insert into public.sales (shop_id, subtotal, total, payment_type, cash_received, change_given, sold_by, created_at)
  values (v_shop, 940, 940, 'cash', 1000, 60, 'cashier', now() - interval '2 hours')
  returning id into v_sale;
  insert into public.sale_items (sale_id, product_id, product_name, quantity, price, cost_price, unit)
  select v_sale, p.id, p.name, q.qty, p.sale_price, p.cost_price, p.unit
  from public.products p
  join (values ('Doodh (Milk) 1L', 2), ('Anday (Eggs) Dozen', 1), ('Sabun (Soap)', 1))
    as q(name, qty) on q.name = p.name
  where p.shop_id = v_shop;

  -- Today: cash sale, Chai Patti + Cheeni = Rs. 635
  insert into public.sales (shop_id, subtotal, total, payment_type, cash_received, change_given, sold_by, created_at)
  values (v_shop, 635, 635, 'cash', 700, 65, 'admin', now() - interval '1 hour')
  returning id into v_sale;
  insert into public.sale_items (sale_id, product_id, product_name, quantity, price, cost_price, unit)
  select v_sale, p.id, p.name, q.qty, p.sale_price, p.cost_price, p.unit
  from public.products p
  join (values ('Chai Patti 250g', 1), ('Cheeni (Sugar) 1kg', 1))
    as q(name, qty) on q.name = p.name
  where p.shop_id = v_shop;

  -- Yesterday: Ali Raza udhaar, Atta + Oil = Rs. 1,980
  insert into public.sales (shop_id, customer_id, subtotal, total, payment_type, sold_by, created_at)
  values (v_shop, v_ali, 1980, 1980, 'udhaar', 'cashier', now() - interval '1 day')
  returning id into v_sale;
  insert into public.sale_items (sale_id, product_id, product_name, quantity, price, cost_price, unit)
  select v_sale, p.id, p.name, q.qty, p.sale_price, p.cost_price, p.unit
  from public.products p
  join (values ('Atta 10kg', 1), ('Cooking Oil 1L', 1))
    as q(name, qty) on q.name = p.name
  where p.shop_id = v_shop;

  -- 3 days ago: Fatima Khan udhaar, Surf + Shampoo x5 + Sabun = Rs. 630
  insert into public.sales (shop_id, customer_id, subtotal, total, payment_type, sold_by, created_at)
  values (v_shop, v_fatima, 630, 630, 'udhaar', 'cashier', now() - interval '3 days')
  returning id into v_sale;
  insert into public.sale_items (sale_id, product_id, product_name, quantity, price, cost_price, unit)
  select v_sale, p.id, p.name, q.qty, p.sale_price, p.cost_price, p.unit
  from public.products p
  join (values ('Surf Excel 500g', 1), ('Shampoo Sachet', 5), ('Sabun (Soap)', 1))
    as q(name, qty) on q.name = p.name
  where p.shop_id = v_shop;

  -- 8 days ago: Usman Tariq udhaar, Ghee + Cheeni = Rs. 1,485
  insert into public.sales (shop_id, customer_id, subtotal, total, payment_type, sold_by, created_at)
  values (v_shop, v_usman, 1485, 1485, 'udhaar', 'admin', now() - interval '8 days')
  returning id into v_sale;
  insert into public.sale_items (sale_id, product_id, product_name, quantity, price, cost_price, unit)
  select v_sale, p.id, p.name, q.qty, p.sale_price, p.cost_price, p.unit
  from public.products p
  join (values ('Desi Ghee 1kg', 1), ('Cheeni (Sugar) 1kg', 1))
    as q(name, qty) on q.name = p.name
  where p.shop_id = v_shop;

  -- Udhaar payments already received
  insert into public.udhaar_payments (shop_id, customer_id, amount, note, created_at)
  values
    (v_shop, v_fatima, 200, 'Partial payment', now() - interval '1 day'),
    (v_shop, v_usman, 500, 'Cash received', now() - interval '6 days');
end $$;
