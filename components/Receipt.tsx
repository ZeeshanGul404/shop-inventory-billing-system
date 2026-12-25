"use client";

// Printable receipt. Print CSS in app/globals.css shows only this card.

import { useEffect, useRef } from "react";
import { formatDate, rs, rs2 } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Sale } from "@/lib/types";

export default function Receipt({
  sale,
  onClose,
}: {
  sale: Sale;
  onClose: () => void;
}) {
  const { state } = useShop();

  // Modal behaviour: focus moves into the dialog on open, Tab cycles
  // between Print/Close, Escape closes.
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const focusables = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []
      );
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Receipt"
        className="flex max-h-[90vh] w-full max-w-sm flex-col rounded-2xl bg-white shadow-xl"
      >
        <div className="min-w-0 overflow-y-auto p-6 pb-2">
        <div id="receipt-print-area">
          <div className="text-center">
            <h2 className="[overflow-wrap:anywhere] text-xl font-bold">{state.shop.name}</h2>
            <p className="text-sm text-slate-500 [overflow-wrap:anywhere]">{state.shop.address}</p>
            <p className="text-sm text-slate-500">{state.shop.phone}</p>
            <p className="mt-2 text-xs text-slate-400">{formatDate(sale.createdAt)}</p>
            <p className="text-xs text-slate-400">
              Bill #{sale.id.slice(0, 8).toUpperCase()}
            </p>
          </div>

          <div className="my-4 border-t border-dashed border-slate-300" />

          <table className="w-full table-fixed text-sm">
            <tbody>
              {sale.items.map((item, i) => (
                <tr key={i}>
                  <td className="min-w-0 py-1 pr-2 [overflow-wrap:anywhere]" title={item.productName}>
                    {item.productName}
                    <span className="block text-xs text-slate-400">
                      {item.quantity} {item.unit} × {rs(item.salePrice)}
                    </span>
                  </td>
                  <td className="w-24 py-1 text-right font-medium">
                    {rs(item.salePrice * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="my-4 border-t border-dashed border-slate-300" />

          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{rs(sale.subtotal)}</dd>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <dt>Discount</dt>
                <dd>-{rs2(sale.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between text-base font-bold">
              <dt>Total</dt>
              <dd>{rs(sale.total)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="shrink-0">Payment</dt>
              <dd className="min-w-0 text-right capitalize [overflow-wrap:anywhere]">
                {sale.paymentType === "udhaar"
                  ? `Udhaar (${sale.customerName ?? "customer"})`
                  : "Cash"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Sold by</dt>
              <dd className="capitalize">{sale.soldBy}</dd>
            </div>
            {sale.cashReceived != null && (
              <>
                <div className="flex justify-between">
                  <dt>Cash received</dt>
                  <dd>{rs(sale.cashReceived)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Change</dt>
                  <dd>{rs(sale.changeGiven ?? 0)}</dd>
                </div>
              </>
            )}
          </dl>

          <p className="mt-6 text-center text-sm text-slate-500">
            Shukriya! Thank you for shopping.
          </p>
        </div>
        </div>

        {/* Sticky footer: Print/Close always visible, even for long receipts. */}
        <div className="flex shrink-0 gap-2 border-t border-slate-100 p-4 print:hidden">
          <button
            onClick={() => window.print()}
            className="flex-1 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700"
          >
            Print receipt
          </button>
          <button
            onClick={onClose}
            className="flex-1 rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
