# 🏪 Shop Inventory & Billing System

Inventory, billing, printable receipts and an **udhaar khata** for small
Pakistani shops — built for kiryana / general stores that still track stock
and customer credit in notebooks.

**Live demo:** https://shop-inventory-billing-system.vercel.app

> 📸 **Screenshots:** coming soon — add dashboard and billing screenshots here
> after deploying (tip: `docs/screenshot-dashboard.png`).

## Features

- **Admin / Cashier roles** — Cashier can bill and manage udhaar, but cannot
  see cost prices, profit or Reports, and cannot add/edit/delete products.
- **Dashboard** — today's sales, bills today, low-stock alerts, pending
  udhaar, recent sales.
- **Products** — search, category filter, stock badges (in stock / low / out),
  add / edit / delete (Admin).
- **Billing (POS)** — tap products to build a cart, quantity controls,
  discount in Rs. or %, cash received + change calculation, udhaar bills
  linked to a customer, stock decreases automatically, overselling is blocked,
  and a **printable receipt**.
- **Customers & Udhaar Khata** — balances per customer, full history of
  udhaar bills and payments, record payments.
- **Sales history** — every bill, with receipt re-view and re-print.
- **Reports (Admin)** — today / last 7 days / this month sales and estimated
  profit, best-selling products, low-stock list.
- **Two data modes** — runs instantly in **demo mode** (seeded kiryana data in
  `localStorage`), or fully connected to **Supabase** (see below). A badge in
  the header always shows which mode you are in.

## Tech stack

- **Next.js** (App Router) + **TypeScript**
- **Tailwind CSS**
- **Supabase** (Postgres database + Row Level Security + an atomic
  `complete_sale` RPC that inserts the sale and decrements stock together)

## Run locally (demo mode — no setup)

```bash
npm install
npm run dev
```

Open http://localhost:3000 — the header badge shows **Demo mode** and the
shop is pre-loaded with demo data: 15 kiryana products with PKR prices,
5 customers, past cash/udhaar sales. Your changes are saved in the browser
(`localStorage`); use **Reset demo data** in the header to start fresh.

## Connect the Supabase database

1. Create a free project at [supabase.com](https://supabase.com).
2. In your project, open **SQL Editor → New query**, paste the contents of
   [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   (Creates tables, Row Level Security policies, and the `complete_sale`
   + `record_payment` functions.)
   Already have an older database? Run
   [`supabase/migration-famous-bugs.sql`](supabase/migration-famous-bugs.sql)
   instead — once, before deploying the updated app.
3. New query again: paste [`supabase/seed.sql`](supabase/seed.sql) and **Run**.
   (Inserts the demo shop, 15 products, 5 customers and past sales.)
4. Go to **Project Settings → API** and copy the **Project URL** and the
   **anon public** key.
5. In this project folder, copy `.env.example` to `.env.local` and fill in:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   ```

6. Restart the dev server (`npm run dev`). The header badge now shows
   **● Supabase connected**, and every operation — products, billing,
   customers, udhaar payments, reports — reads and writes your database.

### ⚠️ Security note (important)

The included RLS policies intentionally let the public **anon** key access
this demo shop's data so the app works without login — perfect for learning
and portfolio demos with fake data. **Before using this for a real shop**,
add Supabase Auth (email/password login), create a `profiles` row per user
with their `shop_id` and `role`, and replace the demo policies with per-shop
policies (an example is in the comments at the top of `supabase/schema.sql`).
**Never** put the `service_role` key in frontend code or `NEXT_PUBLIC_`
variables — it bypasses all security.

## Deploy on Vercel

1. Push this repo to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new).
3. In **Environment Variables**, add `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (same values as `.env.local`) if you want
   the live site connected to Supabase — or skip them to deploy the demo.
4. Deploy. Every push to `main` redeploys automatically.

## Project structure

```
app/            Next.js App Router (layout, page, global styles)
components/     Dashboard, Billing, Products, Customers, SalesHistory,
                Reports, Receipt, ShopApp (shell + tabs)
lib/            types, demo data, formatting helpers, Supabase client,
                ShopContext (data layer: demo localStorage OR Supabase)
supabase/       schema.sql (tables, RLS, RPCs), seed.sql,
                migration-famous-bugs.sql (upgrade an existing DB)
```

## Roadmap / next steps

- [ ] Supabase Auth login with real Admin/Cashier accounts per shop
- [ ] Barcode scanning for billing
- [ ] WhatsApp receipt / udhaar reminder to customers
- [ ] Supplier purchases and stock-in entries
- [ ] Multi-shop support

## Author

**Zeeshan Gul** — Frontend Developer (React, Next.js, TypeScript) exploring cybersecurity & AI · Pakistan
GitHub: [@ZeeshanGul404](https://github.com/ZeeshanGul404)
