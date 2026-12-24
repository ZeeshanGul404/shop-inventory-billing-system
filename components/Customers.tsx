"use client";

// Customers & Udhaar Khata: who owes what, their history, record payments.

import { useState } from "react";
import { customerBalance, formatDate, rs } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Customer } from "@/lib/types";

export default function Customers() {
  const { state, addCustomer, recordPayment } = useShop();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");

  const inputClass =
    "rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

  async function submitCustomer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await addCustomer(name.trim(), phone.trim());
      setName("");
      setPhone("");
    } catch {
      // Error is shown in the header banner; keep the typed values.
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !(Number(payAmount) > 0)) return;
    await recordPayment(selected.id, Number(payAmount), payNote.trim());
    setPayAmount("");
    setPayNote("");
  }

  const history = selected
    ? [
        ...state.sales
          .filter((s) => s.customerId === selected.id && s.paymentType === "udhaar")
          .map((s) => ({
            id: s.id,
            date: s.createdAt,
            label: "Udhaar bill: " + s.items.map((i) => i.productName).join(", "),
            amount: s.total,
            kind: "bill" as const,
          })),
        ...state.payments
          .filter((p) => p.customerId === selected.id)
          .map((p) => ({
            id: p.id,
            date: p.createdAt,
            label: "Payment received" + (p.note ? ` (${p.note})` : ""),
            amount: p.amount,
            kind: "payment" as const,
          })),
      ].sort((a, b) => +new Date(b.date) - +new Date(a.date))
    : [];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-4">
        <form
          onSubmit={submitCustomer}
          className="flex flex-wrap gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
        >
          <input
            required
            placeholder="Customer name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${inputClass} min-w-40 flex-1`}
          />
          <input
            placeholder="Phone (03xx-xxxxxxx)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={`${inputClass} min-w-40 flex-1`}
          />
          <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            + Add customer
          </button>
        </form>

        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <ul className="divide-y divide-slate-100">
            {state.customers.map((c) => {
              const balance = customerBalance(c, state.sales, state.payments);
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setSelected(c)}
                    className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-slate-50 ${
                      selected?.id === c.id ? "bg-brand-50" : ""
                    }`}
                  >
                    <span>
                      <span className="block font-medium">{c.name}</span>
                      <span className="block text-xs text-slate-400">{c.phone}</span>
                    </span>
                    <span
                      className={
                        balance > 0
                          ? "rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700"
                          : "rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700"
                      }
                    >
                      {balance > 0 ? `${rs(balance)} udhaar` : "Clear"}
                    </span>
                  </button>
                </li>
              );
            })}
            {state.customers.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-slate-400">
                No customers yet.
              </li>
            )}
          </ul>
        </div>
      </section>

      <section className="h-fit rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        {!selected ? (
          <p className="text-sm text-slate-500">
            Select a customer to see their udhaar khata and record a payment.
          </p>
        ) : (
          <>
            <h2 className="font-bold text-slate-900">{selected.name}</h2>
            <p className="text-sm text-slate-500">{selected.phone}</p>
            <p className="mt-2 text-lg font-bold">
              Balance:{" "}
              {rs(customerBalance(selected, state.sales, state.payments))}
            </p>

            <form onSubmit={submitPayment} className="mt-4 flex flex-wrap gap-2">
              <input
                type="number"
                min="1"
                required
                placeholder="Payment amount (Rs.)"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={`${inputClass} min-w-36 flex-1`}
              />
              <input
                placeholder="Note (optional)"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                className={`${inputClass} min-w-32 flex-1`}
              />
              <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
                Record payment
              </button>
            </form>

            <h3 className="mt-6 font-semibold text-slate-900">Khata history</h3>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No udhaar history yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {history.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between py-2">
                    <span>
                      {entry.label}
                      <span className="block text-xs text-slate-400">
                        {formatDate(entry.date)}
                      </span>
                    </span>
                    <span
                      className={
                        entry.kind === "bill"
                          ? "font-semibold text-amber-700"
                          : "font-semibold text-emerald-600"
                      }
                    >
                      {entry.kind === "bill" ? "+" : "-"}
                      {rs(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
