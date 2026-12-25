"use client";

import { useState } from "react";
import { formatDate, rs } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Sale } from "@/lib/types";
import Receipt from "./Receipt";

export default function SalesHistory() {
  const { state } = useShop();
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<"all" | "cash" | "udhaar">(
    "all"
  );

  const query = search.trim().toLowerCase();
  const visible = [...state.sales]
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .filter((s) => paymentFilter === "all" || s.paymentType === paymentFilter)
    .filter((s) => {
      if (!query) return true;
      const haystack = [
        s.customerName ?? "",
        s.paymentType,
        s.soldBy,
        formatDate(s.createdAt),
        String(s.total),
        ...s.items.map((i) => i.productName),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search sales by product, customer, payment…"
          aria-label="Search sales"
          className="min-w-48 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />
        <select
          value={paymentFilter}
          onChange={(e) =>
            setPaymentFilter(e.target.value as "all" | "cash" | "udhaar")
          }
          aria-label="Filter by payment type"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All payments</option>
          <option value="cash">Cash</option>
          <option value="udhaar">Udhaar</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3">Date</th>
            <th className="px-4 py-3">Items</th>
            <th className="px-4 py-3">Payment</th>
            <th className="px-4 py-3">Sold by</th>
            <th className="px-4 py-3">Total</th>
            <th className="px-4 py-3">Receipt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {visible.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-3">{formatDate(s.createdAt)}</td>
              <td className="px-4 py-3">
                {s.items.reduce((sum, i) => sum + i.quantity, 0)} item(s)
                <span className="block text-xs text-slate-400">
                  {s.items.map((i) => i.productName).join(", ")}
                </span>
              </td>
              <td className="px-4 py-3 capitalize">
                {s.paymentType}
                {s.customerName && (
                  <span className="block text-xs text-slate-400">{s.customerName}</span>
                )}
              </td>
              <td className="px-4 py-3 capitalize">{s.soldBy}</td>
              <td className="px-4 py-3 font-semibold">{rs(s.total)}</td>
              <td className="px-4 py-3">
                <button
                  onClick={() => setReceipt(s)}
                  aria-label={`View receipt from ${formatDate(s.createdAt)}`}
                  title="View receipt"
                  className="font-semibold text-brand-700 hover:underline"
                >
                  View
                </button>
              </td>
            </tr>
          ))}
          {visible.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                {state.sales.length === 0 ? "No sales yet." : "No sales found."}
              </td>
            </tr>
          )}
        </tbody>
        </table>
      </div>

      {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
