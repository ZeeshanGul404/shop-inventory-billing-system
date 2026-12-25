"use client";

// POS billing: tap products to build a cart, then take cash or udhaar.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  byName,
  matchesSearch,
  MAX_AMOUNT,
  newClientRef,
  pluralUnit,
  roundMoney,
  rs,
  rs2,
} from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { CartLine, PaymentType, Product, Sale } from "@/lib/types";
import Receipt from "./Receipt";

const CART_KEY = "shop-inventory-billing-system-cart";

export default function Billing() {
  const { state, createSale, refreshCart, loading } = useShop();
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
  // Idempotency key for the current checkout attempt. Kept across a
  // failed save so retrying cannot duplicate the bill; reset whenever
  // the bill itself changes.
  const checkoutRef = useRef<string | null>(null);
  const invalidateCheckout = () => {
    checkoutRef.current = null;
  };

  const visible = state.products
    .filter((p) => matchesSearch(p.name, search) || matchesSearch(p.category, search))
    .sort(byName);

  const subtotal = cart.reduce(
    (sum, line) => sum + line.product.salePrice * line.quantity,
    0
  );
  // Cap the displayed discount at the subtotal (percent at 0-100, never
  // negative) so what the cashier sees matches what gets saved.
  const rawDiscount =
    discountType === "percent"
      ? roundMoney(
          (subtotal *
            Math.min(100, Math.max(0, Number(discountValue) || 0))) /
            100
        )
      : Math.max(0, Number(discountValue) || 0);
  const discount = roundMoney(Math.min(rawDiscount, subtotal));
  const total = roundMoney(subtotal - discount);
  const change = roundMoney((Number(cashReceived) || 0) - total);

  const customer = useMemo(
    () => state.customers.find((c) => c.id === customerId) ?? null,
    [state.customers, customerId]
  );

  // Persist the cart so a refresh or tab switch doesn't lose the bill.
  // Only product ids + quantities are stored; prices/stock always come
  // from current data when restored.
  const cartRestored = useRef(false);
  useEffect(() => {
    if (loading || cartRestored.current) return;
    cartRestored.current = true;
    try {
      const saved = window.localStorage.getItem(CART_KEY);
      if (!saved) return;
      const lines = JSON.parse(saved) as { productId: string; quantity: number }[];
      if (!Array.isArray(lines)) return;
      const restored: CartLine[] = [];
      for (const line of lines) {
        const product = state.products.find((p) => p.id === line.productId);
        if (!product || product.stock === 0) continue;
        const quantity = Math.min(
          Math.floor(Number(line.quantity) || 0),
          product.stock
        );
        if (quantity > 0) restored.push({ product, quantity });
      }
      if (restored.length > 0) setCart(restored);
    } catch {
      // Corrupt saved cart: start with an empty bill.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    if (!cartRestored.current) return;
    try {
      window.localStorage.setItem(
        CART_KEY,
        JSON.stringify(
          cart.map((l) => ({ productId: l.product.id, quantity: l.quantity }))
        )
      );
    } catch {
      // Storage unavailable: cart just won't persist.
    }
  }, [cart]);

  // Keep cart lines in sync with current products: if a price/stock was
  // edited (or sold elsewhere, or the product deleted) after adding, the
  // bill must use today's price and never exceed today's stock.
  useEffect(() => {
    if (!cartRestored.current) return;
    setCart((prev) => {
      let changed = false;
      const next: CartLine[] = [];
      for (const line of prev) {
        const product = state.products.find((p) => p.id === line.product.id);
        if (!product || product.stock === 0) {
          changed = true;
          continue;
        }
        const quantity = Math.min(line.quantity, product.stock);
        if (product !== line.product || quantity !== line.quantity) {
          changed = true;
        }
        next.push({ product, quantity });
      }
      return changed ? next : prev;
    });
  }, [state.products]);

  function addToCart(product: Product) {
    invalidateCheckout();
    setError(null);
    const line = cart.find((l) => l.product.id === product.id);
    if (line) {
      if (line.quantity >= product.stock) {
        return setError(
          `Only ${product.stock} ${pluralUnit(product.stock, product.unit)} of ${product.name} in stock.`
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
    invalidateCheckout();
    setCart([]);
    setDiscountValue("");
    setCashReceived("");
    setCustomerId("");
    setError(null);
  }

  function setQuantity(productId: string, quantity: number) {
    invalidateCheckout();
    const line = cart.find((l) => l.product.id === productId);
    if (line && quantity > line.product.stock) {
      setError(
        `Only ${line.product.stock} ${pluralUnit(line.product.stock, line.product.unit)} of ${line.product.name} in stock.`
      );
    } else {
      setError(null);
    }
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
    invalidateCheckout();
    setPaymentType(type);
    setError(null);
    if (type === "udhaar") setCashReceived("");
    if (type === "cash") setCustomerId("");
  }

  async function completeSale() {
    if (busy) return;
    setError(null);
    if (cart.length === 0) return setError("Add at least one product to the bill.");
    if (paymentType === "udhaar" && !customer)
      return setError("Select a customer for udhaar.");
    if (discountType === "rs" && Number(discountValue) > MAX_AMOUNT)
      return setError(`Discount cannot be more than ${rs(MAX_AMOUNT)}.`);
    if (paymentType === "cash" && Number(cashReceived) > MAX_AMOUNT)
      return setError(`Cash received cannot be more than ${rs(MAX_AMOUNT)}.`);
    if (paymentType === "cash" && cashReceived.trim() === "")
      return setError(`Enter the cash received (total is ${rs(total)}).`);
    if (paymentType === "cash" && Number(cashReceived) < total - 0.001)
      return setError("Cash received is less than the total.");

    setBusy(true);
    try {
      // Stale-price guard: re-check prices/stock in the database. If
      // anything changed since items were added, update the bill,
      // warn, and require a fresh confirmation — never complete
      // silently at a stale price.
      const refreshed = await refreshCart(cart);
      if (refreshed.changes.length > 0) {
        setCart(refreshed.cart);
        invalidateCheckout();
        setError(
          "Bill updated: " +
            refreshed.changes.join(" ") +
            " Check the new total and press Complete sale again."
        );
        return;
      }
      if (!checkoutRef.current) checkoutRef.current = newClientRef();
      const sale = await createSale({
        cart: refreshed.cart,
        discount,
        paymentType,
        customer,
        cashReceived:
          paymentType === "cash" && cashReceived !== ""
            ? roundMoney(Number(cashReceived))
            : null,
        clientRef: checkoutRef.current,
      });
      if (!sale) {
        // Database rejected the sale: keep the cart, show no receipt.
        setError(
          "Sale could not be saved — your cart is kept. Check stock and try again."
        );
        return;
      }
      setReceipt(sale);
      checkoutRef.current = null;
      clearCart();
      setPaymentType("cash");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Sale could not be saved — your cart is kept. Check stock and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full max-w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      {/* Product picker */}
      <section className="min-w-0 lg:col-span-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products to add…"
          aria-label="Search products to add"
          className="mb-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visible.map((p) => (
            <button
              key={p.id}
              onClick={() => addToCart(p)}
              disabled={p.stock === 0}
              className="min-w-0 rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-500 disabled:opacity-40"
            >
              <span className="block [overflow-wrap:anywhere] font-semibold text-slate-900" title={p.name}>{p.name}</span>
              <span className="mt-1 block text-sm text-brand-700">{rs(p.salePrice)}</span>
              <span className="mt-1 block text-xs text-slate-400">
                {p.stock === 0
                  ? "Out of stock"
                  : `${p.stock} ${pluralUnit(p.stock, p.unit)} in stock`}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Cart */}
      <section className="h-fit min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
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
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere] font-medium" title={line.product.name}>{line.product.name}</span>
                  <span className="shrink-0 font-semibold">
                    {rs(line.product.salePrice * line.quantity)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={() => setQuantity(line.product.id, line.quantity - 1)}
                    aria-label={`Remove one ${line.product.name}`}
                    title={`Remove one ${line.product.name}`}
                    className="h-7 w-7 rounded bg-slate-100 font-bold hover:bg-slate-200"
                  >
                    −
                  </button>
                  <span className="min-w-8 text-center">{line.quantity}</span>
                  <button
                    onClick={() => setQuantity(line.product.id, line.quantity + 1)}
                    aria-label={`Add one more ${line.product.name}`}
                    title={`Add one more ${line.product.name}`}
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
          <div className="flex items-end gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Discount
              </span>
              <input
                type="number"
                min="0"
                max={discountType === "percent" ? 100 : MAX_AMOUNT}
                step="0.01"
                inputMode="decimal"
                placeholder="Discount"
                value={discountValue}
                onChange={(e) => { invalidateCheckout(); setDiscountValue(e.target.value); }}
                className={inputClass}
              />
            </label>
            <select
              value={discountType}
              onChange={(e) => { invalidateCheckout(); setDiscountType(e.target.value as "rs" | "percent"); }}
              aria-label="Discount type"
              className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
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
            <label className="block min-w-0">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Customer (udhaar khata)
              </span>
              <select
                value={customerId}
                onChange={(e) => { invalidateCheckout(); setCustomerId(e.target.value); }}
                className={inputClass}
              >
                <option value="">Select customer for udhaar…</option>
                {[...state.customers].sort(byName).map((c) => (
                  <option key={c.id} value={c.id} title={c.name}>
                    {c.phone ? `${c.name} (${c.phone})` : c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {paymentType === "cash" && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Cash received (Rs.)
              </span>
              <input
                type="number"
                min="0"
                max={MAX_AMOUNT}
                step="0.01"
                inputMode="decimal"
                placeholder="Cash received (Rs.)"
                value={cashReceived}
                onChange={(e) => { invalidateCheckout(); setCashReceived(e.target.value); }}
                className={inputClass}
              />
            </label>
          )}

          <dl className="space-y-1">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
              <dd>{rs(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <dt>Discount</dt>
                <dd>-{rs2(discount)}</dd>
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

          {cart.length > 0 && subtotal > 0 && discount > 0 && total === 0 && (
            <p className="font-medium text-amber-600">
              ⚠️ Total is Rs. 0 — free bill
            </p>
          )}

          {error && <p className="min-w-0 font-medium text-red-600 [overflow-wrap:anywhere]">{error}</p>}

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
