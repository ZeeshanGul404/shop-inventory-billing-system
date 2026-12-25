"use client";

// Admin-only reports: sales + estimated profit, best sellers, low stock.

import { byName, daysAgo, isThisMonth, isToday, pluralUnit, roundMoney, rs, saleProfit } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Sale } from "@/lib/types";

function summarize(sales: Sale[]) {
  return {
    bills: sales.length,
    total: sales.reduce((sum, s) => sum + s.total, 0),
    profit: sales.reduce((sum, s) => sum + saleProfit(s), 0),
  };
}

export default function Reports() {
  const { state, role } = useShop();

  if (role !== "admin") {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">
        🔒 Reports are for Admin only. Switch to Admin to see sales and profit.
      </div>
    );
  }

  const periods = [
    { label: "Today", sales: state.sales.filter((s) => isToday(s.createdAt)) },
    { label: "Last 7 days", sales: state.sales.filter((s) => daysAgo(s.createdAt, 6)) },
    { label: "This month", sales: state.sales.filter((s) => isThisMonth(s.createdAt)) },
  ];

  // Best sellers by quantity across all sales.
  const byProduct = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const sale of state.sales) {
    // Allocate the sale's discount across its items: revenue reflects
    // what was actually received (a Rs. 20 item sold for Rs. 17 after
    // discount counts as Rs. 17), matching saleProfit's total − cost.
    const scale = sale.subtotal > 0 ? sale.total / sale.subtotal : 0;
    for (const item of sale.items) {
      const entry = byProduct.get(item.productName) ?? {
        name: item.productName,
        qty: 0,
        revenue: 0,
      };
      entry.qty += item.quantity;
      entry.revenue += item.salePrice * item.quantity * scale;
      byProduct.set(item.productName, entry);
    }
  }
  const bestSellers = Array.from(byProduct.values())
    .map((p) => ({ ...p, revenue: roundMoney(p.revenue) }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);
  const maxQty = bestSellers[0]?.qty ?? 1;

  // Out-of-stock first, then lowest stock; name breaks ties.
  const lowStock = state.products
    .filter((p) => p.stock <= p.lowStockLimit)
    .sort((a, b) => a.stock - b.stock || byName(a, b));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {periods.map((period) => {
          const summary = summarize(period.sales);
          return (
            <div
              key={period.label}
              className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
            >
              <p className="text-sm font-medium text-slate-500">{period.label}</p>
              <p className="mt-1 text-2xl font-bold">{rs(summary.total)}</p>
              <p className="mt-1 text-sm text-slate-500">
                {summary.bills} bill(s) · est. profit{" "}
                <span className="font-semibold text-emerald-600">
                  {rs(summary.profit)}
                </span>
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">Best-selling products</h2>
          {bestSellers.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No sales yet.</p>
          ) : (
            <ul className="mt-4 space-y-3 text-sm">
              {bestSellers.map((p) => (
                <li key={p.name}>
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere] font-medium">{p.name}</span>
                    <span className="shrink-0 text-slate-500">
                      {p.qty} sold · {rs(p.revenue)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-brand-500"
                      style={{ width: `${(p.qty / maxQty) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">Low stock — order soon</h2>
          {lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nothing is low right now.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {lowStock.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.name}</span>
                  <span className="shrink-0 font-semibold text-amber-700">
                    {p.stock} {pluralUnit(p.stock, p.unit)} left (limit {p.lowStockLimit})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
