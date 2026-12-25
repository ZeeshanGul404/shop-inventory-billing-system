"use client";

// POS billing: tap products to build a cart, then take cash or udhaar.

import { useMemo, useState } from "react";
import { rs } from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { CartLine, PaymentType, Product, Sale } from "@/lib/types";
import Receipt from "./Receipt";

export default function Billing() {
  const { state, createSale } = useShop();
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountValue, setDiscountValue] = useState("");
  const [discountType, setDiscountType] = useState<"rs" | "percent">("rs");
  const [paymentType, setPaymentType] = useState<PaymentType>("cash");
  const [customerId, setCustomerId] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [busy, setBusy] = useState(false);

  const visible = state.products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  const subtotal = cart.reduce(
    (sum, line) => sum + line.product.salePrice * line.quantity,
    0
  );
  // Cap the displayed discount at the subtotal (percent at 0-100, never
  // negative) so what the cashier sees matches what gets saved.
  const rawDiscount =
    discountType === "percent"
      ? Math.round(
          (subtotal *
            Math.min(100, Math.max(0, Number(discountValue) || 0))) /
            100
        )
      : Math.max(0, Number(discountValue) || 0);
  const discount = Math.min(rawDiscount, subtotal);
  const total = subtotal - discount;
  const change = (Number(cashReceived) || 0) - total;

  const customer = useMemo(
    () => state.customers.find((c) => c.id === customerId) ?? null,
    [state.customers, customerId]
  );

  function addToCart(product: Product) {
    setError(null);
    const line = cart.find((l) => l.product.id === product.id);
    if (line) {
      if (line.quantity >= product.stock) {
        return setError(
          `Only ${product.stock} ${product.unit} of ${product.name} in stock.`
        );
      }
      setCart(
        cart.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        )
      );
      return;
    }
    if (product.stock === 0) {
      return setError(`${product.name} is out of stock.`);
    }
    setCart([...cart, { product, quantity: 1 }]);
  }

  function clearCart() {
    setCart([]);
    setDiscountValue("");
    setCashReceived("");
    setCustomerId("");
    setError(null);
  }

  function setQuantity(productId: string, quantity: number) {
    const next = cart
      .map((l) => {
        if (l.product.id !== productId) return l;
        return { ...l, quantity: Math.min(quantity, l.product.stock) };
      })
      .filter((l) => l.quantity > 0);
    setCart(next);
    if (next.length === 0) {
      // Don't leave stale cash/discount/error behind an empty cart.
      setDiscountValue("");
      setCashReceived("");
      setError(null);
    }
  }

  function switchPaymentType(type: PaymentType) {
    setPaymentType(type);
    setError(null);
    if (type === "udhaar") setCashReceived("");
    if (type === "cash") setCustomerId("");
  }

  async function completeSale() {
    setError(null);
    if (cart.length === 0) return setError("Add at least one product to the bill.");
    if (paymentType === "udhaar" && !customer)
      return setError("Select a customer for udhaar.");
    if (paymentType === "cash" && cashReceived !== "" && Number(cashReceived) < total)
      return setError("Cash received is less than the total.");

    setBusy(true);
    try {
      const sale = await createSale({
        cart,
        discount,
        paymentType,
        customer,
        cashReceived:
          paymentType === "cash" && cashReceived !== ""
            ? Number(cashReceived)
            : null,
      });
      if (!sale) {
        // Database rejected the sale: keep the cart, show no receipt.
        setError(
          "Sale could not be saved — your cart is kept. Check stock and try again."
        );
        return;
      }
      setReceipt(sale);
      clearCart();
      setPaymentType("cash");
    } catch {
      setError(
        "Sale could not be saved — your cart is kept. Check stock and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      {/* Product picker */}
      <section className="lg:col-span-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products to add…"
          className="mb-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visible.map((p) => (
            <button
              key={p.id}
              onClick={() => addToCart(p)}
              disabled={p.stock === 0}
              className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-500 disabled:opacity-40"
            >
              <span className="block font-semibold text-slate-900">{p.name}</span>
              <span className="mt-1 block text-sm text-brand-700">{rs(p.salePrice)}</span>
              <span className="mt-1 block text-xs text-slate-400">
                {p.stock === 0 ? "Out of stock" : `${p.stock} ${p.unit} in stock`}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Cart */}
      <section className="h-fit rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Bill</h2>
          {cart.length > 0 && (
            <button
              onClick={clearCart}
              className="text-sm font-semibold text-red-600 hover:underline"
            >
              Clear cart
            </button>
          )}
        </div>

        {cart.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Tap a product to add it to the bill.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {cart.map((line) => (
              <li key={line.product.id} className="py-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{line.product.name}</span>
                  <span className="font-semibold">
                    {rs(line.product.salePrice * line.quantity)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={() => setQuantity(line.product.id, line.quantity - 1)}
                    className="h-7 w-7 rounded bg-slate-100 font-bold hover:bg-slate-200"
                  >
                    −
                  </button>
                  <span className="min-w-8 text-center">{line.quantity}</span>
                  <button
                    onClick={() => setQuantity(line.product.id, line.quantity + 1)}
                    className="h-7 w-7 rounded bg-slate-100 font-bold hover:bg-slate-200"
                  >
                    +
                  </button>
                  <span className="text-xs text-slate-400">
                    × {rs(line.product.salePrice)} · max {line.product.stock}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              placeholder="Discount"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className={inputClass}
            />
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as "rs" | "percent")}
              className="rounded-lg border border-slate-300 px-2 text-sm"
            >
              <option value="rs">Rs.</option>
              <option value="percent">%</option>
            </select>
          </div>

          <div className="flex gap-2">
            {(["cash", "udhaar"] as PaymentType[]).map((type) => (
              <button
                key={type}
                onClick={() => switchPaymentType(type)}
                className={
                  paymentType === type
                    ? "flex-1 rounded-lg bg-brand-600 px-3 py-2 font-semibold capitalize text-white"
                    : "flex-1 rounded-lg bg-slate-100 px-3 py-2 font-semibold capitalize text-slate-600 hover:bg-slate-200"
                }
              >
                {type}
              </button>
            ))}
          </div>

          {paymentType === "udhaar" && (
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className={inputClass}
            >
              <option value="">Select customer for udhaar…</option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </select>
          )}

          {paymentType === "cash" && (
            <input
              type="number"
              min="0"
              placeholder="Cash received (Rs.)"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              className={inputClass}
            />
          )}

          <dl className="space-y-1">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
              <dd>{rs(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <dt>Discount</dt>
                <dd>-{rs(discount)}</dd>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold">
              <dt>Total</dt>
              <dd>{rs(total)}</dd>
            </div>
            {paymentType === "cash" && cashReceived !== "" && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Change</dt>
                <dd className={change < 0 ? "font-semibold text-red-600" : ""}>
                  {rs(Math.max(0, change))}
                </dd>
              </div>
            )}
          </dl>

          {error && <p className="font-medium text-red-600">{error}</p>}

          <button
            onClick={completeSale}
            disabled={busy || cart.length === 0}
            className="w-full rounded-lg bg-brand-600 px-4 py-3 font-bold text-white hover:bg-brand-700 disabled:opacity-40"
          >
            {busy ? "Saving…" : paymentType === "udhaar" ? "Save udhaar bill" : "Complete sale"}
          </button>
        </div>
      </section>

      {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
