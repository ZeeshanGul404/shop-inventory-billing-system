// Small formatting + calculation helpers used across the UI.

import type { Customer, Sale, UdhaarPayment } from "./types";

// Upper bounds: huge typo values (extra zeros) must never save or
// distort totals. Enforced in the UI (max attr + checks) and again in
// ShopContext, so no code path can bypass them.
export const MAX_PRICE = 10_000_000; // Rs. 1 crore per product
export const MAX_STOCK = 1_000_000;
export const MAX_AMOUNT = 100_000_000; // Rs. 10 crore cash/payment/discount
export const MAX_NAME_LENGTH = 80;
export const MAX_NOTE_LENGTH = 500;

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

/** Normalize search text: trim, collapse repeated spaces, lowercase.
 * Applied to BOTH the query and the text being searched, so
 * "QA   TEST" still finds "QA Test". */
export function normalizeSearch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function matchesSearch(text: string, query: string): boolean {
  const q = normalizeSearch(query);
  return !q || normalizeSearch(text).includes(q);
}

/** Round to paisa (2 decimals) so float math like 0.1 + 0.2 stays exact. */
export function roundMoney(amount: number): number {
  // Epsilon nudge so 1.005 rounds to 1.01, not 1.00 (float storage).
  const sign = amount < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(amount) * 100 + 1e-9)) / 100;
}

/** Always two decimals: Rs. 10.00. Used where paisa must be visible
 * consistently (discount lines), unlike rs() which drops ".00". */
export function rs2(amount: number): string {
  const rounded = roundMoney(amount);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}Rs. ${Math.abs(rounded).toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Value for a money <input>: 33.33000183 (float32 from the DB) -> "33.33". */
export function moneyInputValue(amount: number): string {
  const rounded = roundMoney(amount);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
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

// All shop dates/times are Pakistan time, whatever timezone the
// device/browser is set to — a shop PC on UTC must not shift
// "today's sales" by five hours.
export const SHOP_TIME_ZONE = "Asia/Karachi";

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-PK", {
    timeZone: SHOP_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Calendar day (year/month/day) of a moment in Pakistan time. */
function karachiDay(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** Whole days since epoch for the Pakistan calendar day of `date`. */
function karachiDayNumber(date: Date): number {
  const { year, month, day } = karachiDay(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function isToday(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return karachiDayNumber(d) === karachiDayNumber(new Date());
}

/** True when the date is today or within the previous `days` Pakistan
 * calendar days (future-dated rows never count). */
export function daysAgo(iso: string, days: number): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const diff = karachiDayNumber(new Date()) - karachiDayNumber(d);
  return diff >= 0 && diff <= days;
}

export function isThisMonth(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  if (karachiDayNumber(d) > karachiDayNumber(new Date())) return false;
  const saleDay = karachiDay(d);
  const today = karachiDay(new Date());
  return saleDay.year === today.year && saleDay.month === today.month;
}

/** Estimated profit of one sale: total received minus cost of goods. */
export function saleProfit(sale: Sale): number {
  const cost = sale.items.reduce((sum, i) => sum + i.costPrice * i.quantity, 0);
  return roundMoney(sale.total - cost);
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
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}-${random}`;
}

/** Idempotency key for one checkout/payment attempt: retrying the same
 * attempt reuses it (server returns the existing row), a new attempt
 * gets a fresh one. */
export function newClientRef(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : newId("ref");
}

/** Turn a raw database/PostgREST error into a message a cashier can act
 * on. Raw Postgres text (table/constraint names) never reaches the UI;
 * our own RPC messages are already friendly and pass through. */
export function friendlyErrorMessage(error: unknown): string {
  const err = (error ?? {}) as { code?: string; message?: string };
  const code = err.code ?? "";
  const message =
    error instanceof Error ? error.message : (err.message ?? String(error ?? ""));
  const lower = message.toLowerCase();

  // Messages raised by our own RPCs / validation are already friendly.
  const friendlyPrefixes = [
    "not enough stock",
    "sale needs",
    "udhaar sale needs",
    "customer not found",
    "product not found",
    "quantity must",
    "enter the cash",
    "cash received is less",
    "payment is more than",
    "has no udhaar balance",
    "enter a payment",
    "bill total is too large",
    "note is too long",
    "no shop found",
  ];
  if (friendlyPrefixes.some((prefix) => lower.includes(prefix))) return message;

  if (code === "23505" || lower.includes("duplicate key")) {
    return "That name already exists. Edit the existing entry instead of adding a duplicate.";
  }
  if (code === "23514" || lower.includes("violates check constraint")) {
    return "One of the values is not allowed (check prices, stock and amounts are in range).";
  }
  if (code === "23503" || lower.includes("violates foreign key")) {
    return "That record is linked to existing bills/history, so it cannot be changed that way.";
  }
  if (
    code === "42501" ||
    lower.includes("permission denied") ||
    lower.includes("row-level security")
  ) {
    return "The database refused that change. Check the Supabase setup (schema/grants) and try again.";
  }
  if (code === "22003" || lower.includes("numeric field overflow")) {
    return "That amount is too large to save. Check for extra zeros.";
  }
  if (
    code === "PGRST202" ||
    lower.includes("could not find the function") ||
    lower.includes("schema cache")
  ) {
    return "The database needs its latest update (run supabase/migration-famous-bugs.sql), then try again.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "Network problem — check your internet and try again. Nothing was saved twice.";
  }
  if (lower.includes("invalid input syntax")) {
    return "One of the values has the wrong format. Check the form and try again.";
  }
  return "Something went wrong saving to the database. Please try again.";
}
