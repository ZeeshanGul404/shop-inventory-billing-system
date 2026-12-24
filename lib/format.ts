// Small formatting + calculation helpers used across the UI.

import type { Customer, Sale, UdhaarPayment } from "./types";

/** Rs. 1,400 */
export function rs(amount: number): string {
  return "Rs. " + Math.round(amount).toLocaleString("en-PK");
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-PK", {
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
  return borrowed - paid;
}

export function newId(prefix: string): string {
  return prefix + "-" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}
