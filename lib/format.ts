// Small formatting + calculation helpers used across the UI.

import type { Customer, Sale, UdhaarPayment } from "./types";

// Upper bounds: huge typo values (extra zeros) must never save or
// distort totals. Enforced in the UI (max attr + checks) and again in
// ShopContext, so no code path can bypass them.
export const MAX_PRICE = 10_000_000; // Rs. 1 crore per product
export const MAX_STOCK = 1_000_000;
export const MAX_AMOUNT = 100_000_000; // Rs. 10 crore cash/payment/discount

/** Phone is optional; if given it must look like a real phone number:
 * digits with optional leading +, spaces, dashes, parentheses, and
 * 10–15 digits total. Returns an error message, or null when valid. */
export function phoneError(phone: string): string | null {
  const value = phone.trim();
  if (!value) return null;
  const digits = value.replace(/\D/g, "").length;
  if (!/^\+?[0-9\s\-()]+$/.test(value) || digits < 10 || digits > 15) {
    return "Enter a valid phone number (10–15 digits, e.g. 0300-1234567), or leave it blank.";
  }
  return null;
}

/** "1 piece" but "3 pieces"; kg/litre don't change. */
export function pluralUnit(quantity: number, unit: string): string {
  if (quantity === 1) return unit;
  if (unit === "piece") return "pieces";
  if (unit === "pack") return "packs";
  return unit;
}

/** Case-insensitive name ordering for product/customer lists. */
export function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

/** Round to paisa (2 decimals) so float math like 0.1 + 0.2 stays exact. */
export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/** Rs. 1,400 — and Rs. 99.50 when there are paisa. */
export function rs(amount: number): string {
  const rounded = roundMoney(amount);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);
  const text = Number.isInteger(abs)
    ? abs.toLocaleString("en-PK")
    : abs.toLocaleString("en-PK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return `${sign}Rs. ${text}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function daysAgo(iso: string, days: number): boolean {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  cutoff.setHours(0, 0, 0, 0);
  return new Date(iso) >= cutoff;
}

export function isThisMonth(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

/** Estimated profit of one sale: total received minus cost of goods. */
export function saleProfit(sale: Sale): number {
  const cost = sale.items.reduce((sum, i) => sum + i.costPrice * i.quantity, 0);
  return sale.total - cost;
}

/** How much udhaar a customer still owes: udhaar bills minus payments. */
export function customerBalance(
  customer: Customer,
  sales: Sale[],
  payments: UdhaarPayment[]
): number {
  const borrowed = sales
    .filter((s) => s.customerId === customer.id && s.paymentType === "udhaar")
    .reduce((sum, s) => sum + s.total, 0);
  const paid = payments
    .filter((p) => p.customerId === customer.id)
    .reduce((sum, p) => sum + p.amount, 0);
  return roundMoney(borrowed - paid);
}

export function newId(prefix: string): string {
  return prefix + "-" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}
