"use client";

// Central shop state + data layer.
//
// Two modes, same UI:
//  - Supabase mode: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
//    are set in .env.local. All reads/writes go to Supabase tables.
//  - Demo mode: no env vars. Seeded kiryana data, saved in localStorage.
//
// Every action updates local state immediately (fast UI) and, in Supabase
// mode, also writes to the database. If a database write fails, the error
// is shown in the header so nothing fails silently.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { demoState } from "./demo-data";
import {
  byName,
  customerBalance,
  friendlyErrorMessage,
  MAX_AMOUNT,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_PRICE,
  MAX_STOCK,
  newClientRef,
  newId,
  normalizeSearch,
  phoneError,
  roundMoney,
  rs,
} from "./format";
import { getSupabase, supabaseConfigured } from "./supabase";
import type {
  CartLine,
  Customer,
  PaymentType,
  Product,
  Role,
  Sale,
  ShopState,
  UdhaarPayment,
} from "./types";

const STORAGE_KEY = "shop-inventory-billing-system-v1";
const ROLE_KEY = "shop-inventory-billing-system-role";

export interface ShopContextValue {
  state: ShopState;
  role: Role;
  setRole: (role: Role) => void;
  mode: "demo" | "supabase";
  /** True only after data was actually loaded from Supabase. */
  connected: boolean;
  loading: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  /** initialStock = stock shown when the edit form opened; the edit is
   * applied as a delta against fresh DB stock, never as a stale
   * absolute overwrite. */
  saveProduct: (product: Product, initialStock?: number) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addCustomer: (name: string, phone: string) => Promise<Customer>;
  recordPayment: (
    customerId: string,
    amount: number,
    note: string,
    clientRef?: string
  ) => Promise<void>;
  /** Re-check cart prices/stock against the database before checkout.
   * Returns the refreshed cart plus human-readable changes; when
   * changes is non-empty the caller must show them and re-confirm
   * instead of completing at stale prices. */
  refreshCart: (
    cart: CartLine[]
  ) => Promise<{ cart: CartLine[]; changes: string[] }>;
  createSale: (input: {
    cart: CartLine[];
    discount: number;
    paymentType: PaymentType;
    customer: Customer | null;
    cashReceived: number | null;
    /** Idempotency key for this checkout attempt (retry-safe). */
    clientRef?: string;
    /** Null when the sale could not be saved (no receipt should be shown). */
  }) => Promise<Sale | null>;
  resetDemo: () => void;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside <ShopProvider>");
  return ctx;
}

// ---------- Supabase row mapping (snake_case DB -> camelCase app) ----------

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    name: String(row.name),
    category: String(row.category ?? "General"),
    costPrice: Number(row.cost_price ?? 0),
    salePrice: Number(row.sale_price ?? 0),
    stock: Number(row.stock ?? 0),
    unit: String(row.unit ?? "piece"),
    lowStockLimit: Number(row.low_stock_limit ?? 5),
  };
}

async function loadFromSupabase(): Promise<ShopState> {
  const supabase = getSupabase()!;
  const { data: shops, error: shopError } = await supabase
    .from("shops")
    .select("*")
    .limit(1);
  if (shopError) throw new Error(friendlyErrorMessage(shopError));
  if (!shops || shops.length === 0) {
    throw new Error(
      "No shop found in Supabase. Run supabase/schema.sql then supabase/seed.sql in the SQL editor."
    );
  }
  const shop = shops[0];

  const [products, customers, sales, payments] = await Promise.all([
    supabase.from("products").select("*").eq("shop_id", shop.id).order("name"),
    supabase.from("customers").select("*").eq("shop_id", shop.id).order("name"),
    supabase
      .from("sales")
      .select("*")
      .eq("shop_id", shop.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("udhaar_payments")
      .select("*")
      .eq("shop_id", shop.id)
      .order("created_at", { ascending: false }),
  ]);
  for (const result of [products, customers, sales, payments]) {
    if (result.error) throw new Error(friendlyErrorMessage(result.error));
  }

  // Only this shop's sale items (not every shop's).
  const saleIds = (sales.data ?? []).map((s) => s.id);
  const items = saleIds.length
    ? await supabase.from("sale_items").select("*").in("sale_id", saleIds)
    : { data: [], error: null };
  if (items.error) throw new Error(friendlyErrorMessage(items.error));

  const customerName = new Map(
    (customers.data ?? []).map((c) => [String(c.id), String(c.name)])
  );

  return {
    shop: {
      id: String(shop.id),
      name: String(shop.name),
      address: String(shop.address ?? ""),
      phone: String(shop.phone ?? ""),
    },
    products: (products.data ?? []).map(mapProduct),
    customers: (customers.data ?? []).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      phone: String(c.phone ?? ""),
    })),
    sales: (sales.data ?? []).map((s) => ({
      id: String(s.id),
      createdAt: String(s.created_at),
      customerId: s.customer_id ? String(s.customer_id) : null,
      customerName: s.customer_id
        ? customerName.get(String(s.customer_id)) ?? null
        : null,
      items: (items.data ?? [])
        .filter((i) => String(i.sale_id) === String(s.id))
        .map((i) => ({
          productId: i.product_id ? String(i.product_id) : null,
          productName: String(i.product_name ?? "Product"),
          quantity: Number(i.quantity),
          salePrice: Number(i.price),
          costPrice: Number(i.cost_price ?? 0),
          unit: String(i.unit ?? "piece"),
        })),
      subtotal: Number(s.subtotal ?? s.total),
      discount: Number(s.discount ?? 0),
      total: Number(s.total),
      paymentType: s.payment_type === "udhaar" ? "udhaar" : "cash",
      cashReceived: s.cash_received == null ? null : Number(s.cash_received),
      changeGiven: s.change_given == null ? null : Number(s.change_given),
      soldBy: s.sold_by === "admin" ? "admin" : "cashier",
      clientRef: s.client_ref ? String(s.client_ref) : null,
    })),
    payments: (payments.data ?? []).map((p) => ({
      id: String(p.id),
      customerId: String(p.customer_id),
      amount: Number(p.amount),
      note: String(p.note ?? ""),
      createdAt: String(p.created_at),
      clientRef: p.client_ref ? String(p.client_ref) : null,
    })),
  };
}

// ---------- Demo-save validation ----------
// A tampered/corrupt localStorage save (e.g. products: [null]) must
// fall back to the demo seed, never crash rendering.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function isStr(value: unknown): value is string {
  return typeof value === "string";
}

function validShopState(value: unknown): value is ShopState {
  if (!isRecord(value) || !isRecord(value.shop)) return false;
  if (!isStr(value.shop.id) || !isStr(value.shop.name)) return false;
  if (
    !Array.isArray(value.products) ||
    !Array.isArray(value.customers) ||
    !Array.isArray(value.sales) ||
    !Array.isArray(value.payments)
  ) {
    return false;
  }
  const productOk = (p: unknown) =>
    isRecord(p) &&
    isStr(p.id) && isStr(p.name) && isStr(p.category) && isStr(p.unit) &&
    isNum(p.costPrice) && isNum(p.salePrice) && isNum(p.stock) &&
    isNum(p.lowStockLimit);
  const customerOk = (c: unknown) =>
    isRecord(c) && isStr(c.id) && isStr(c.name) && isStr(c.phone);
  const itemOk = (i: unknown) =>
    isRecord(i) &&
    isStr(i.productName) && isStr(i.unit) &&
    isNum(i.quantity) && isNum(i.salePrice) && isNum(i.costPrice);
  const saleOk = (s: unknown) =>
    isRecord(s) &&
    isStr(s.id) && isStr(s.createdAt) &&
    Array.isArray(s.items) && s.items.every(itemOk) &&
    isNum(s.subtotal) && isNum(s.discount) && isNum(s.total) &&
    (s.paymentType === "cash" || s.paymentType === "udhaar") &&
    (s.soldBy === "admin" || s.soldBy === "cashier");
  const paymentOk = (p: unknown) =>
    isRecord(p) &&
    isStr(p.id) && isStr(p.customerId) && isNum(p.amount) &&
    isStr(p.note) && isStr(p.createdAt);
  return (
    value.products.every(productOk) &&
    value.customers.every(customerOk) &&
    value.sales.every(saleOk) &&
    value.payments.every(paymentOk)
  );
}

// ---------- Provider ----------

export function ShopProvider({ children }: { children: ReactNode }) {
  const mode: "demo" | "supabase" = supabaseConfigured ? "supabase" : "demo";
  const [state, setState] = useState<ShopState>(() => demoState());
  const [role, setRoleState] = useState<Role>("admin");

  // Persist the role so a Cashier refreshing the page stays Cashier
  // instead of silently getting Admin back.
  const setRole = useCallback((next: Role) => {
    setRoleState(next);
    try {
      window.localStorage.setItem(ROLE_KEY, next);
    } catch {
      // Storage unavailable: role just won't persist.
    }
  }, []);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const loaded = useRef(false);

  // First load: Supabase if configured, otherwise localStorage / demo seed.
  useEffect(() => {
    try {
      const savedRole = window.localStorage.getItem(ROLE_KEY);
      if (savedRole === "admin" || savedRole === "cashier") {
        setRoleState(savedRole);
      }
    } catch {
      // Keep the default Admin role.
    }
    async function load() {
      if (mode === "supabase") {
        try {
          setState(await loadFromSupabase());
          setConnected(true);
          setSyncError(null);
        } catch (err) {
          setSyncError(
            "Supabase connection problem: " +
              (err instanceof Error ? err.message : String(err))
          );
        }
      } else {
        try {
          const saved = window.localStorage.getItem(STORAGE_KEY);
          if (saved) {
            const parsed: unknown = JSON.parse(saved);
            // Deep-validate: only trust saved data whose every record
            // has the expected shape, or rendering could crash.
            if (validShopState(parsed)) {
              setState(parsed);
            }
          }
        } catch {
          // Corrupt saved data: keep the fresh demo seed.
        }
      }
      loaded.current = true;
      setLoading(false);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist demo-mode changes so a refresh keeps your data.
  useEffect(() => {
    if (mode === "demo" && loaded.current) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Quota exceeded / storage unavailable: demo data just won't
        // persist — never crash the app over it.
      }
    }
  }, [state, mode]);

  const reportError = useCallback(
    async (action: string, error: unknown) => {
      setSyncError(
        `Could not save ${action} to Supabase: ${friendlyErrorMessage(error)}`
      );
      // Roll back the optimistic local change by reloading the truth
      // from the database, so the UI never shows unsaved data as saved.
      try {
        setState(await loadFromSupabase());
        setConnected(true);
      } catch {
        setConnected(false);
      }
    },
    []
  );

  const saveProduct = useCallback(
    async (rawProduct: Product, initialStock?: number) => {
      const product: Product = {
        ...rawProduct,
        name: rawProduct.name.trim(),
        category: rawProduct.category.trim() || "General",
        unit: rawProduct.unit.trim() || "piece",
        costPrice: roundMoney(rawProduct.costPrice),
        salePrice: roundMoney(rawProduct.salePrice),
        stock: Math.floor(rawProduct.stock),
        lowStockLimit: Math.floor(rawProduct.lowStockLimit),
      };
      if (!product.name) throw new Error("Product name is required.");
      if (product.name.length > MAX_NAME_LENGTH) {
        throw new Error(
          `Product name is too long (${MAX_NAME_LENGTH} characters maximum). Shorten it and try again.`
        );
      }
      if (product.category.length > MAX_NAME_LENGTH) {
        throw new Error(
          `Category is too long (${MAX_NAME_LENGTH} characters maximum).`
        );
      }
      if (!Number.isFinite(product.salePrice) || product.salePrice <= 0) {
        throw new Error("Sale price must be more than Rs. 0.");
      }
      if (!Number.isFinite(product.costPrice) || product.costPrice < 0) {
        throw new Error("Cost price cannot be negative.");
      }
      if (!Number.isFinite(product.stock) || product.stock < 0) {
        throw new Error("Stock cannot be negative.");
      }
      if (!Number.isFinite(product.lowStockLimit) || product.lowStockLimit < 0) {
        throw new Error("Low-stock limit cannot be negative.");
      }
      if (product.costPrice > MAX_PRICE || product.salePrice > MAX_PRICE) {
        throw new Error(`Price cannot be more than ${rs(MAX_PRICE)}.`);
      }
      if (product.stock > MAX_STOCK || product.lowStockLimit > MAX_STOCK) {
        throw new Error(
          `Stock cannot be more than ${MAX_STOCK.toLocaleString("en-PK")}.`
        );
      }
      const duplicate = state.products.find(
        (p) =>
          p.id !== product.id &&
          normalizeSearch(p.name) === normalizeSearch(product.name)
      );
      if (duplicate) {
        throw new Error(
          `A product named "${duplicate.name}" already exists. Edit that one instead of adding a duplicate.`
        );
      }
      const isNew = !state.products.some((p) => p.id === product.id);

      if (mode === "supabase") {
        const supabase = getSupabase()!;
        if (isNew) {
          setState((prev) => ({
            ...prev,
            products: [...prev.products, product].sort(byName),
          }));
          const { data, error } = await supabase
            .from("products")
            .insert({
              shop_id: state.shop.id,
              name: product.name,
              category: product.category,
              cost_price: product.costPrice,
              sale_price: product.salePrice,
              stock: product.stock,
              unit: product.unit,
              low_stock_limit: product.lowStockLimit,
            })
            .select()
            .single();
          if (error) {
            await reportError("product", error);
            throw new Error(friendlyErrorMessage(error));
          }
          // Swap the temporary local id for the real database id.
          setState((prev) => ({
            ...prev,
            products: prev.products
              .map((p) => (p.id === product.id ? mapProduct(data) : p))
              .sort(byName),
          }));
        } else {
          // Lost-update guard: re-read the product, apply the stock
          // edit as a DELTA from what the form showed (initialStock),
          // and only update if updated_at still matches what we read.
          // A sale in another tab can no longer be overwritten by a
          // stale absolute stock value.
          const { data: fresh, error: readError } = await supabase
            .from("products")
            .select("*")
            .eq("id", product.id)
            .eq("shop_id", state.shop.id)
            .single();
          if (readError || !fresh) {
            throw new Error(
              "This product was changed or deleted elsewhere. Refresh and try again."
            );
          }
          const freshProduct = mapProduct(fresh);
          const stockDelta =
            initialStock == null ? 0 : product.stock - Math.floor(initialStock);
          const newStock = freshProduct.stock + stockDelta;
          if (newStock < 0) {
            throw new Error(
              `Stock changed elsewhere — only ${freshProduct.stock} left now. Refresh and try again.`
            );
          }
          if (newStock > MAX_STOCK) {
            throw new Error(
              `Stock cannot be more than ${MAX_STOCK.toLocaleString("en-PK")}.`
            );
          }
          const finalProduct: Product = { ...product, stock: newStock };
          setState((prev) => ({
            ...prev,
            products: prev.products
              .map((p) => (p.id === product.id ? finalProduct : p))
              .sort(byName),
          }));
          const { data: updated, error } = await supabase
            .from("products")
            .update({
              name: finalProduct.name,
              category: finalProduct.category,
              cost_price: finalProduct.costPrice,
              sale_price: finalProduct.salePrice,
              stock: finalProduct.stock,
              unit: finalProduct.unit,
              low_stock_limit: finalProduct.lowStockLimit,
            })
            .eq("id", product.id)
            .eq("updated_at", String(fresh.updated_at))
            .select();
          if (error) {
            await reportError("product", error);
            throw new Error(friendlyErrorMessage(error));
          }
          if (!updated || updated.length === 0) {
            await reportError(
              "product",
              new Error("Product changed elsewhere")
            );
            throw new Error(
              "This product was just changed elsewhere. The latest values are loaded — check and save again."
            );
          }
          setState((prev) => ({
            ...prev,
            products: prev.products
              .map((p) => (p.id === product.id ? mapProduct(updated[0]) : p))
              .sort(byName),
          }));
        }
      } else {
        setState((prev) => ({
          ...prev,
          // Keep the list name-sorted so a new/renamed product appears
          // in its proper place immediately, without a refresh.
          products: (isNew
            ? [...prev.products, product]
            : prev.products.map((p) => (p.id === product.id ? product : p))
          ).sort(byName),
        }));
      }
      setSyncError(null);
    },
    [mode, state.products, state.shop.id, reportError]
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
      }));
      if (mode === "supabase") {
        const { error } = await getSupabase()!
          .from("products")
          .delete()
          .eq("id", id);
        if (error) {
          await reportError("product delete", error);
          return;
        }
      }
      setSyncError(null);
    },
    [mode, reportError]
  );

  const addCustomer = useCallback(
    async (name: string, phone: string): Promise<Customer> => {
      if (!name.trim()) throw new Error("Customer name is required.");
      if (name.trim().length > MAX_NAME_LENGTH) {
        throw new Error(
          `Customer name is too long (${MAX_NAME_LENGTH} characters maximum). Shorten it and try again.`
        );
      }
      const duplicate = state.customers.find(
        (c) => normalizeSearch(c.name) === normalizeSearch(name)
      );
      if (duplicate) {
        throw new Error(
          `A customer named "${duplicate.name}" already exists in the khata. Use that entry, or add a distinguishing detail to the name (e.g. "${duplicate.name} - Street 2").`
        );
      }
      phone = phone.trim();
      const badPhone = phoneError(phone);
      if (badPhone) throw new Error(badPhone);
      let customer: Customer = { id: newId("c"), name: name.trim(), phone };
      if (mode === "supabase") {
        const { data, error } = await getSupabase()!
          .from("customers")
          .insert({ shop_id: state.shop.id, name: name.trim(), phone })
          .select()
          .single();
        if (error) {
          await reportError("customer", error);
          throw new Error(friendlyErrorMessage(error));
        } else {
          customer = {
            id: String(data.id),
            name: String(data.name),
            phone: String(data.phone ?? ""),
          };
        }
      }
      setState((prev) => ({
        ...prev,
        customers: [...prev.customers, customer].sort(byName),
      }));
      setSyncError(null);
      return customer;
    },
    [mode, state.customers, state.shop.id, reportError]
  );

  const recordPayment = useCallback(
    async (
      customerId: string,
      amount: number,
      note: string,
      clientRef?: string
    ) => {
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) throw new Error("Customer not found.");
      amount = roundMoney(amount);
      note = note.trim();
      if (!(amount > 0)) throw new Error("Enter a payment amount above Rs. 0.");
      if (!Number.isFinite(amount) || amount > MAX_AMOUNT) {
        throw new Error(`Payment cannot be more than ${rs(MAX_AMOUNT)}.`);
      }
      if (note.length > MAX_NOTE_LENGTH) {
        throw new Error(
          `Note is too long (${MAX_NOTE_LENGTH} characters maximum). Shorten it and try again.`
        );
      }
      // Fast local check for a friendly message; in Supabase mode the
      // record_payment RPC re-checks under a row lock against the
      // real database balance, so a stale tab cannot overpay.
      const balance = customerBalance(customer, state.sales, state.payments);
      if (balance <= 0) {
        throw new Error(`${customer.name} has no udhaar balance to pay.`);
      }
      if (amount > balance + 0.001) {
        throw new Error(
          `Payment is more than the udhaar balance. ${customer.name} owes ${rs(balance)}.`
        );
      }

      if (mode === "supabase") {
        const { data, error } = await getSupabase()!.rpc("record_payment", {
          p_shop_id: state.shop.id,
          p_customer_id: customerId,
          p_amount: amount,
          p_note: note,
          p_client_ref: clientRef ?? newClientRef(),
        });
        if (error) {
          await reportError("udhaar payment", error);
          throw new Error(friendlyErrorMessage(error));
        }
        const result = (data ?? {}) as Record<string, unknown>;
        const payment: UdhaarPayment = {
          id: String(result.payment_id ?? newId("pay")),
          customerId,
          amount: roundMoney(Number(result.amount ?? amount)),
          note: String(result.note ?? note),
          createdAt: String(result.created_at ?? new Date().toISOString()),
          clientRef: clientRef ?? null,
        };
        setState((prev) =>
          prev.payments.some((pay) => pay.id === payment.id)
            ? prev // idempotent retry: already recorded locally
            : { ...prev, payments: [payment, ...prev.payments] }
        );
      } else {
        const payment: UdhaarPayment = {
          id: newId("pay"),
          customerId,
          amount,
          note,
          createdAt: new Date().toISOString(),
          clientRef: clientRef ?? null,
        };
        setState((prev) => ({
          ...prev,
          payments: [payment, ...prev.payments],
        }));
      }
      setSyncError(null);
    },
    [mode, state.customers, state.sales, state.payments, state.shop.id, reportError]
  );

  const refreshCart = useCallback(
    async (
      cart: CartLine[]
    ): Promise<{ cart: CartLine[]; changes: string[] }> => {
      let freshProducts = state.products;
      if (mode === "supabase" && cart.length > 0) {
        const { data, error } = await getSupabase()!
          .from("products")
          .select("*")
          .eq("shop_id", state.shop.id)
          .in(
            "id",
            cart.map((line) => line.product.id)
          );
        if (error) throw new Error(friendlyErrorMessage(error));
        freshProducts = (data ?? []).map(mapProduct);
      }
      const changes: string[] = [];
      const next: CartLine[] = [];
      for (const line of cart) {
        const fresh = freshProducts.find((p) => p.id === line.product.id);
        if (!fresh) {
          changes.push(`${line.product.name} is no longer available and was removed from the bill.`);
          continue;
        }
        if (roundMoney(fresh.salePrice) !== roundMoney(line.product.salePrice)) {
          changes.push(
            `${fresh.name} price changed ${rs(line.product.salePrice)} → ${rs(fresh.salePrice)}.`
          );
        }
        if (fresh.stock === 0) {
          changes.push(`${fresh.name} is now out of stock and was removed from the bill.`);
          continue;
        }
        const quantity = Math.min(line.quantity, fresh.stock);
        if (quantity < line.quantity) {
          changes.push(
            `Only ${fresh.stock} ${fresh.unit} of ${fresh.name} left — quantity reduced from ${line.quantity} to ${quantity}.`
          );
        }
        next.push({ product: fresh, quantity });
      }
      return { cart: next, changes };
    },
    [mode, state.products, state.shop.id]
  );

  const createSale = useCallback(
    async (input: {
      cart: CartLine[];
      discount: number;
      paymentType: PaymentType;
      customer: Customer | null;
      cashReceived: number | null;
      clientRef?: string;
    }): Promise<Sale | null> => {
      if (input.cart.length === 0) {
        throw new Error("Add at least one product to the bill.");
      }
      if (
        input.cart.some(
          (line) => !Number.isInteger(line.quantity) || line.quantity <= 0
        )
      ) {
        throw new Error("Cart quantities must be whole numbers above 0.");
      }
      if (input.paymentType === "udhaar" && !input.customer) {
        throw new Error("Select a customer for udhaar.");
      }
      if (!Number.isFinite(input.discount) || input.discount > MAX_AMOUNT) {
        throw new Error(`Discount cannot be more than ${rs(MAX_AMOUNT)}.`);
      }
      if (
        input.cashReceived != null &&
        (!Number.isFinite(input.cashReceived) ||
          input.cashReceived > MAX_AMOUNT)
      ) {
        throw new Error(`Cash received cannot be more than ${rs(MAX_AMOUNT)}.`);
      }
      const subtotal = roundMoney(
        input.cart.reduce(
          (sum, line) => sum + roundMoney(line.product.salePrice) * line.quantity,
          0
        )
      );
      const discount = roundMoney(
        Math.min(Math.max(0, input.discount), subtotal)
      );
      const total = roundMoney(subtotal - discount);
      // Cash is stored/displayed exactly as entered (to the paisa);
      // change is always cash − total, never derived from anything else.
      const cashReceived =
        input.paymentType === "cash" && input.cashReceived != null
          ? roundMoney(input.cashReceived)
          : null;
      if (input.paymentType === "cash") {
        if (cashReceived == null || Number.isNaN(cashReceived)) {
          throw new Error(`Enter the cash received (total is ${rs(total)}).`);
        }
        if (cashReceived < total - 0.001) {
          throw new Error("Cash received is less than the total.");
        }
      }
      const clientRef = input.clientRef ?? newClientRef();
      const localSale: Sale = {
        id: newId("s"),
        createdAt: new Date().toISOString(),
        customerId: input.customer?.id ?? null,
        customerName: input.customer?.name ?? null,
        items: input.cart.map((line) => ({
          productId: line.product.id,
          productName: line.product.name,
          quantity: line.quantity,
          salePrice: roundMoney(line.product.salePrice),
          costPrice: roundMoney(line.product.costPrice),
          unit: line.product.unit,
        })),
        subtotal,
        discount,
        total,
        paymentType: input.paymentType,
        cashReceived,
        changeGiven:
          cashReceived != null ? roundMoney(cashReceived - total) : null,
        soldBy: role,
        clientRef,
      };

      if (mode === "demo") {
        setState((prev) => ({
          ...prev,
          sales: [localSale, ...prev.sales],
          products: prev.products.map((prod) => {
            const line = input.cart.find((l) => l.product.id === prod.id);
            return line
              ? { ...prod, stock: Math.max(0, prod.stock - line.quantity) }
              : prod;
          }),
        }));
        setSyncError(null);
        return localSale;
      }

      // Supabase: one atomic RPC (sale + items + stock decrement, or
      // nothing). No optimistic local sale first — the receipt is
      // built from the RECORDED sale fetched back, so receipt, cash
      // and books can never disagree. p_client_ref makes a retry of
      // the same checkout attempt return the existing sale.
      const supabase = getSupabase()!;
      const { data: saleId, error } = await supabase.rpc("complete_sale", {
        p_shop_id: state.shop.id,
        p_customer_id: input.customer?.id ?? null,
        p_items: input.cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
        })),
        p_discount: discount,
        p_payment_type: input.paymentType,
        p_cash_received: cashReceived,
        p_sold_by: role,
        p_client_ref: clientRef,
      });
      if (error || !saleId) {
        // Sale was rolled back: signal failure so Billing keeps the
        // cart and does not show a receipt for an unsaved sale.
        await reportError("sale", error ?? new Error("Sale was not saved"));
        return null;
      }

      // Fetch the recorded sale + items for the receipt and local state.
      const [saleRow, itemRows] = await Promise.all([
        supabase.from("sales").select("*").eq("id", String(saleId)).single(),
        supabase.from("sale_items").select("*").eq("sale_id", String(saleId)),
      ]);
      let recorded: Sale = { ...localSale, id: String(saleId) };
      if (!saleRow.error && saleRow.data) {
        const row = saleRow.data;
        const recordedTotal = roundMoney(Number(row.total));
        const recordedCash =
          row.cash_received == null ? null : roundMoney(Number(row.cash_received));
        recorded = {
          id: String(row.id),
          createdAt: String(row.created_at),
          customerId: row.customer_id ? String(row.customer_id) : null,
          customerName: input.customer?.name ?? null,
          items: (itemRows.data ?? []).map((i) => ({
            productId: i.product_id ? String(i.product_id) : null,
            productName: String(i.product_name ?? "Product"),
            quantity: Number(i.quantity),
            salePrice: roundMoney(Number(i.price)),
            costPrice: roundMoney(Number(i.cost_price ?? 0)),
            unit: String(i.unit ?? "piece"),
          })),
          subtotal: roundMoney(Number(row.subtotal ?? row.total)),
          discount: roundMoney(Number(row.discount ?? 0)),
          total: recordedTotal,
          paymentType: row.payment_type === "udhaar" ? "udhaar" : "cash",
          cashReceived: recordedCash,
          changeGiven:
            recordedCash != null
              ? roundMoney(recordedCash - recordedTotal)
              : row.change_given == null
                ? null
                : roundMoney(Number(row.change_given)),
          soldBy: row.sold_by === "admin" ? "admin" : "cashier",
          clientRef: row.client_ref ? String(row.client_ref) : clientRef,
        };
        if (recorded.items.length === 0) recorded.items = localSale.items;
      }

      setState((prev) => {
        if (prev.sales.some((existing) => existing.id === recorded.id)) {
          return prev; // idempotent retry: already in local state
        }
        return {
          ...prev,
          sales: [recorded, ...prev.sales],
          products: prev.products.map((prod) => {
            const line = input.cart.find((l) => l.product.id === prod.id);
            return line
              ? { ...prod, stock: Math.max(0, prod.stock - line.quantity) }
              : prod;
          }),
        };
      });
      setSyncError(null);
      return recorded;
    },
    [mode, role, state.shop.id, reportError]
  );

  const resetDemo = useCallback(() => {
    if (mode !== "demo") return;
    window.localStorage.removeItem(STORAGE_KEY);
    setState(demoState());
  }, [mode]);

  return (
    <ShopContext.Provider
      value={{
        state,
        role,
        setRole,
        mode,
        connected,
        loading,
        syncError,
        clearSyncError: () => setSyncError(null),
        saveProduct,
        deleteProduct,
        addCustomer,
        recordPayment,
        refreshCart,
        createSale,
        resetDemo,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}
