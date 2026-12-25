"use client";

import { byName, customerBalance, formatDate, isToday, pluralUnit, rs } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { state, role } = useShop();
  const todaySales = state.sales.filter((s) => isToday(s.createdAt));
  const todayTotal = todaySales.reduce((sum, s) => sum + s.total, 0);
  // Out-of-stock first, then lowest stock; name breaks ties.
  const lowStock = state.products
    .filter((p) => p.stock <= p.lowStockLimit)
    .sort((a, b) => a.stock - b.stock || byName(a, b));
  const pendingUdhaar = state.customers.reduce(
    (sum, c) => sum + Math.max(0, customerBalance(c, state.sales, state.payments)),
    0
  );
  const stockValue = state.products.reduce(
    (sum, p) => sum + p.costPrice * p.stock,
    0
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Today's sales" value={rs(todayTotal)} />
        <StatCard label="Bills today" value={String(todaySales.length)} />
        <StatCard label="Pending udhaar" value={rs(pendingUdhaar)} />
        {role === "admin" ? (
          <StatCard
            label="Stock value (cost)"
            value={rs(stockValue)}
            hint={`${state.products.length} products`}
          />
        ) : (
          <StatCard label="Products" value={String(state.products.length)} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">⚠️ Low stock alerts</h2>
          {lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">All products are well stocked.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {lowStock.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.name}</span>
                  <span
                    className={
                      p.stock === 0
                        ? "shrink-0 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700"
                        : "shrink-0 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700"
                    }
                  >
                    {p.stock === 0
                      ? "Out of stock"
                      : `${p.stock} ${pluralUnit(p.stock, p.unit)} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">Recent sales</h2>
          {state.sales.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No sales yet. Make your first bill!</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {[...state.sales].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {s.items.map((i) => i.productName).join(", ")}
                    <span className="block [overflow-wrap:anywhere] text-xs text-slate-400">
                      {formatDate(s.createdAt)} · {s.paymentType}
                      {s.customerName ? ` · ${s.customerName}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold">{rs(s.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
