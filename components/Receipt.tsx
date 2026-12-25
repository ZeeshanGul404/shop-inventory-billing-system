"use client";

// Printable receipt. Print CSS in app/globals.css shows only this card.

import { useEffect } from "react";
import { formatDate, rs } from "@/lib/format";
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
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
        role="dialog"
        aria-modal="true"
        aria-label="Receipt"
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div id="receipt-print-area">
          <div className="text-center">
            <h2 className="text-xl font-bold">{state.shop.name}</h2>
            <p className="text-sm text-slate-500">{state.shop.address}</p>
            <p className="text-sm text-slate-500">{state.shop.phone}</p>
            <p className="mt-2 text-xs text-slate-400">{formatDate(sale.createdAt)}</p>
            <p className="text-xs text-slate-400">
              Bill #{sale.id.slice(0, 8).toUpperCase()}
            </p>
          </div>

          <div className="my-4 border-t border-dashed border-slate-300" />

          <table className="w-full text-sm">
            <tbody>
              {sale.items.map((item, i) => (
                <tr key={i}>
                  <td className="py-1">
                    {item.productName}
                    <span className="block text-xs text-slate-400">
                      {item.quantity} {item.unit} × {rs(item.salePrice)}
                    </span>
                  </td>
                  <td className="py-1 text-right font-medium">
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
                <dd>-{rs(sale.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between text-base font-bold">
              <dt>Total</dt>
              <dd>{rs(sale.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Payment</dt>
              <dd className="capitalize">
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

        <div className="mt-6 flex gap-2 print:hidden">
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
