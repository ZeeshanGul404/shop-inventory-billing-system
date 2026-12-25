"use client";

// Customers & Udhaar Khata: who owes what, their history, record payments.

import { useRef, useState } from "react";
import {
  byName,
  customerBalance,
  formatDate,
  matchesSearch,
  MAX_AMOUNT,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  newClientRef,
  phoneError,
  rs,
} from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Customer } from "@/lib/types";

export default function Customers() {
  const { state, addCustomer, recordPayment } = useShop();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [recordingPayment, setRecordingPayment] = useState(false);

  const visibleCustomers = state.customers
    .filter((c) => matchesSearch(c.name, search) || matchesSearch(c.phone, search))
    .sort(byName);
  // Idempotency key for the current payment attempt (retry-safe).
  const paymentRef = useRef<string | null>(null);

  const selectedBalance = selected
    ? customerBalance(selected, state.sales, state.payments)
    : 0;

  const inputClass =
    "rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

  async function submitCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (addingCustomer) return;
    if (!name.trim()) return setFormError("Customer name is required.");
    if (name.trim().length > MAX_NAME_LENGTH) {
      return setFormError(
        `Customer name is too long (${MAX_NAME_LENGTH} characters maximum). Shorten it and try again.`
      );
    }
    const badPhone = phoneError(phone);
    if (badPhone) return setFormError(badPhone);
    setFormError(null);
    setAddingCustomer(true);
    try {
      await addCustomer(name.trim(), phone.trim());
      setName("");
      setPhone("");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Customer could not be saved."
      );
    } finally {
      setAddingCustomer(false);
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || recordingPayment) return;
    const amount = Number(payAmount);
    if (!(amount > 0)) return setPayError("Enter a payment amount above Rs. 0.");
    if (amount > MAX_AMOUNT) {
      return setPayError(`Payment cannot be more than ${rs(MAX_AMOUNT)}.`);
    }
    if (selectedBalance <= 0) {
      return setPayError(`${selected.name} has no udhaar balance to pay.`);
    }
    if (amount > selectedBalance + 0.001) {
      return setPayError(
        `Payment is more than the udhaar balance. ${selected.name} owes ${rs(selectedBalance)}.`
      );
    }
    if (payNote.trim().length > MAX_NOTE_LENGTH) {
      return setPayError(
        `Note is too long (${MAX_NOTE_LENGTH} characters maximum). Shorten it and try again.`
      );
    }
    setPayError(null);
    setRecordingPayment(true);
    try {
      if (!paymentRef.current) paymentRef.current = newClientRef();
      await recordPayment(selected.id, amount, payNote.trim(), paymentRef.current);
      paymentRef.current = null;
      setPayAmount("");
      setPayNote("");
    } catch (err) {
      setPayError(
        err instanceof Error ? err.message : "Payment could not be saved."
      );
    } finally {
      setRecordingPayment(false);
    }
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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="min-w-0 space-y-4">
        <form
          onSubmit={submitCustomer}
          className="flex flex-wrap gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
        >
          <label className="min-w-40 flex-1">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Customer name
            </span>
            <input
              required
              placeholder="Customer name"
              autoComplete="name"
              maxLength={MAX_NAME_LENGTH + 1}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
              className={`${inputClass} w-full`}
            />
          </label>
          <label className="min-w-40 flex-1">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Phone
            </span>
            <input
              type="tel"
              placeholder="Phone (03xx-xxxxxxx)"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setFormError(null);
              }}
              className={`${inputClass} w-full`}
            />
          </label>
          <button
            disabled={addingCustomer}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
          >
            {addingCustomer ? "Adding…" : "+ Add customer"}
          </button>
          {formError && (
            <p className="w-full min-w-0 text-sm font-medium text-red-600 [overflow-wrap:anywhere]">{formError}</p>
          )}
        </form>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customers by name or phone…"
          aria-label="Search customers"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />

        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <ul className="divide-y divide-slate-100">
            {visibleCustomers.map((c) => {
              const balance = customerBalance(c, state.sales, state.payments);
              return (
                <li key={c.id}>
                  <button
                    onClick={() => {
                      paymentRef.current = null;
                      setSelected(c);
                      setPayError(null);
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 ${
                      selected?.id === c.id ? "bg-brand-50" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium" title={c.name}>{c.name}</span>
                      <span className="block truncate text-xs text-slate-400" title={c.phone}>{c.phone}</span>
                    </span>
                    <span
                      className={
                        "shrink-0 " +
                        (balance > 0
                          ? "rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700"
                          : balance < 0
                            ? "rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700"
                            : "rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700")
                      }
                    >
                      {balance > 0
                        ? `${rs(balance)} udhaar`
                        : balance < 0
                          ? `${rs(balance)} overpaid`
                          : "Clear"}
                    </span>
                  </button>
                </li>
              );
            })}
            {visibleCustomers.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-slate-400">
                {state.customers.length === 0
                  ? "No customers yet."
                  : "No customers found."}
              </li>
            )}
          </ul>
        </div>
      </section>

      <section className="h-fit min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        {!selected ? (
          <p className="text-sm text-slate-500">
            Select a customer to see their udhaar khata and record a payment.
          </p>
        ) : (
          <>
            <h2 className="[overflow-wrap:anywhere] font-bold text-slate-900" title={selected.name}>{selected.name}</h2>
            <p className="truncate text-sm text-slate-500" title={selected.phone}>{selected.phone}</p>
            <p className="mt-2 text-lg font-bold">
              Balance: {rs(selectedBalance)}
              {selectedBalance < 0 && (
                <span className="ml-2 text-sm font-semibold text-red-600">
                  (overpaid)
                </span>
              )}
            </p>

            <form onSubmit={submitPayment} className="mt-4 flex flex-wrap items-end gap-2">
              <label className="min-w-36 flex-1">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Payment amount (Rs.)
                </span>
                <input
                  type="number"
                  min="0.01"
                  max={MAX_AMOUNT}
                  step="0.01"
                  inputMode="decimal"
                  required
                  placeholder="Payment amount (Rs.)"
                  value={payAmount}
                  onChange={(e) => {
                    paymentRef.current = null;
                    setPayAmount(e.target.value);
                    setPayError(null);
                  }}
                  className={`${inputClass} w-full`}
                />
              </label>
              <label className="min-w-32 flex-1">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Note (optional)
                </span>
                <input
                  placeholder="Note (optional)"
                  maxLength={MAX_NOTE_LENGTH + 1}
                  value={payNote}
                  onChange={(e) => { paymentRef.current = null; setPayNote(e.target.value); }}
                  className={`${inputClass} w-full`}
                />
              </label>
              <button
                disabled={recordingPayment}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                {recordingPayment ? "Saving…" : "Record payment"}
              </button>
              {payError && (
                <p className="w-full min-w-0 text-sm font-medium text-red-600 [overflow-wrap:anywhere]">{payError}</p>
              )}
            </form>

            <h3 className="mt-6 font-semibold text-slate-900">Khata history</h3>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No udhaar history yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {history.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      {entry.label}
                      <span className="block text-xs text-slate-400">
                        {formatDate(entry.date)}
                      </span>
                    </span>
                    <span
                      className={
                        "shrink-0 " +
                        (entry.kind === "bill"
                          ? "font-semibold text-amber-700"
                          : "font-semibold text-emerald-600")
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
