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
  MAX_AMOUNT,
  MAX_PRICE,
  MAX_STOCK,
  newId,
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
  saveProduct: (product: Product) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addCustomer: (name: string, phone: string) => Promise<Customer>;
  recordPayment: (customerId: string, amount: number, note: string) => Promise<void>;
  createSale: (input: {
    cart: CartLine[];
    discount: number;
    paymentType: PaymentType;
    customer: Customer | null;
    cashReceived: number | null;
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
  if (shopError) throw new Error(shopError.message);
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
    if (result.error) throw new Error(result.error.message);
  }

  // Only this shop's sale items (not every shop's).
  const saleIds = (sales.data ?? []).map((s) => s.id);
  const items = saleIds.length
    ? await supabase.from("sale_items").select("*").in("sale_id", saleIds)
    : { data: [], error: null };
  if (items.error) throw new Error(items.error.message);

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
    })),
    payments: (payments.data ?? []).map((p) => ({
      id: String(p.id),
      customerId: String(p.customer_id),
      amount: Number(p.amount),
      note: String(p.note ?? ""),
      createdAt: String(p.created_at),
    })),
  };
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
            const parsed = JSON.parse(saved) as ShopState;
            // Only trust saved data with the expected shape; an old or
            // corrupt save would otherwise crash the whole app.
            if (
              parsed &&
              parsed.shop &&
              Array.isArray(parsed.products) &&
              Array.isArray(parsed.customers) &&
              Array.isArray(parsed.sales) &&
              Array.isArray(parsed.payments)
            ) {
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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  }, [state, mode]);

  const reportError = useCallback(
    async (action: string, message: string) => {
      setSyncError(`Could not save ${action} to Supabase: ${message}`);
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
    async (rawProduct: Product) => {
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
          p.name.trim().toLowerCase() === product.name.toLowerCase()
      );
      if (duplicate) {
        throw new Error(
          `A product named "${duplicate.name}" already exists. Edit that one instead of adding a duplicate.`
        );
      }
      const isNew = !state.products.some((p) => p.id === product.id);
      setState((prev) => ({
        ...prev,
        // Keep the list name-sorted so a new/renamed product appears in
        // its proper place immediately, without a refresh.
        products: (isNew
          ? [...prev.products, product]
          : prev.products.map((p) => (p.id === product.id ? product : p))
        ).sort(byName),
      }));

      if (mode === "supabase") {
        const supabase = getSupabase()!;
        const row = {
          shop_id: state.shop.id,
          name: product.name,
          category: product.category,
          cost_price: product.costPrice,
          sale_price: product.salePrice,
          stock: product.stock,
          unit: product.unit,
          low_stock_limit: product.lowStockLimit,
        };
        if (isNew) {
          const { data, error } = await supabase
            .from("products")
            .insert(row)
            .select()
            .single();
          if (error) {
            await reportError("product", error.message);
            throw new Error(error.message);
          }
          // Swap the temporary local id for the real database id.
          setState((prev) => ({
            ...prev,
            products: prev.products
              .map((p) => (p.id === product.id ? mapProduct(data) : p))
              .sort(byName),
          }));
        } else {
          const { error } = await supabase
            .from("products")
            .update(row)
            .eq("id", product.id);
          if (error) {
            await reportError("product", error.message);
            throw new Error(error.message);
          }
        }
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
          await reportError("product delete", error.message);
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
      const duplicate = state.customers.find(
        (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()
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
          await reportError("customer", error.message);
          throw new Error(error.message);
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
    async (customerId: string, amount: number, note: string) => {
      // Block overpayment: a payment can never exceed what the customer
      // actually owes, so balances can't go negative.
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) throw new Error("Customer not found.");
      amount = roundMoney(amount);
      if (!(amount > 0)) throw new Error("Enter a payment amount above Rs. 0.");
      if (!Number.isFinite(amount) || amount > MAX_AMOUNT) {
        throw new Error(`Payment cannot be more than ${rs(MAX_AMOUNT)}.`);
      }
      const balance = customerBalance(customer, state.sales, state.payments);
      if (balance <= 0) {
        throw new Error(`${customer.name} has no udhaar balance to pay.`);
      }
      if (amount > balance + 0.001) {
        throw new Error(
          `Payment is more than the udhaar balance. ${customer.name} owes ${rs(balance)}.`
        );
      }
      const payment: UdhaarPayment = {
        id: newId("pay"),
        customerId,
        amount,
        note,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, payments: [payment, ...prev.payments] }));

      if (mode === "supabase") {
        const { error } = await getSupabase()!.from("udhaar_payments").insert({
          shop_id: state.shop.id,
          customer_id: customerId,
          amount,
          note,
        });
        if (error) {
          await reportError("udhaar payment", error.message);
          throw new Error(error.message);
        }
      }
      setSyncError(null);
    },
    [mode, state.customers, state.sales, state.payments, state.shop.id, reportError]
  );

  const createSale = useCallback(
    async (input: {
      cart: CartLine[];
      discount: number;
      paymentType: PaymentType;
      customer: Customer | null;
      cashReceived: number | null;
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
          (sum, line) => sum + line.product.salePrice * line.quantity,
          0
        )
      );
      const discount = roundMoney(
        Math.min(Math.max(0, input.discount), subtotal)
      );
      const total = roundMoney(subtotal - discount);
      if (input.paymentType === "cash") {
        if (input.cashReceived == null || Number.isNaN(input.cashReceived)) {
          throw new Error(
            `Enter the cash received (total is ${rs(total)}).`
          );
        }
        if (input.cashReceived < total - 0.001) {
          throw new Error("Cash received is less than the total.");
        }
      }
      const sale: Sale = {
        id: newId("s"),
        createdAt: new Date().toISOString(),
        customerId: input.customer?.id ?? null,
        customerName: input.customer?.name ?? null,
        items: input.cart.map((line) => ({
          productId: line.product.id,
          productName: line.product.name,
          quantity: line.quantity,
          salePrice: line.product.salePrice,
          costPrice: line.product.costPrice,
          unit: line.product.unit,
        })),
        subtotal,
        discount,
        total,
        paymentType: input.paymentType,
        cashReceived: input.cashReceived,
        changeGiven:
          input.cashReceived != null
            ? roundMoney(Math.max(0, input.cashReceived - total))
            : null,
        soldBy: role,
      };

      // Optimistic local update: add sale, decrement stock.
      setState((prev) => ({
        ...prev,
        sales: [sale, ...prev.sales],
        products: prev.products.map((p) => {
          const line = input.cart.find((l) => l.product.id === p.id);
          return line ? { ...p, stock: Math.max(0, p.stock - line.quantity) } : p;
        }),
      }));

      if (mode === "supabase") {
        // One atomic RPC: inserts the sale + items and decrements stock,
        // or fails completely (e.g. not enough stock). See supabase/schema.sql.
        const { data, error } = await getSupabase()!.rpc("complete_sale", {
          p_shop_id: state.shop.id,
          p_customer_id: input.customer?.id ?? null,
          p_items: input.cart.map((line) => ({
            product_id: line.product.id,
            quantity: line.quantity,
          })),
          p_discount: discount,
          p_payment_type: input.paymentType,
          p_cash_received: input.cashReceived,
          p_sold_by: role,
        });
        if (error) {
          // Sale was rolled back: signal failure so Billing keeps the
          // cart and does not show a receipt for an unsaved sale.
          await reportError("sale", error.message);
          return null;
        } else if (data) {
          setState((prev) => ({
            ...prev,
            sales: prev.sales.map((s) =>
              s.id === sale.id ? { ...s, id: String(data) } : s
            ),
          }));
          sale.id = String(data);
        }
      }

      setSyncError(null);
      return sale;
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
        createSale,
        resetDemo,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}
