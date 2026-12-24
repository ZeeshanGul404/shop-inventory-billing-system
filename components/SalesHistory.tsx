"use client";

import { useState } from "react";
import { formatDate, rs } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Sale } from "@/lib/types";
import Receipt from "./Receipt";

export default function SalesHistory() {
  const { state } = useShop();
  const [receipt, setReceipt] = useState<Sale | null>(null);

  return (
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
          {[...state.sales].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).map((s) => (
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
                  className="font-semibold text-brand-700 hover:underline"
                >
                  View
                </button>
              </td>
            </tr>
          ))}
          {state.sales.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                No sales yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
