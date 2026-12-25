"use client";

// App shell: header (shop name, mode indicator, role switcher) + tabs.

import { useState } from "react";
import { useShop } from "@/lib/ShopContext";
import type { Role } from "@/lib/types";
import Billing from "./Billing";
import Customers from "./Customers";
import Dashboard from "./Dashboard";
import Products from "./Products";
import Reports from "./Reports";
import SalesHistory from "./SalesHistory";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "billing", label: "Billing" },
  { id: "products", label: "Products" },
  { id: "customers", label: "Customers / Udhaar" },
  { id: "sales", label: "Sales" },
  { id: "reports", label: "Reports" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function ShopApp() {
  const { state, role, setRole, mode, connected, loading, syncError, resetDemo } = useShop();
  const [tab, setTab] = useState<TabId>("dashboard");

  // Cashier never sees the Reports tab.
  const visibleTabs = TABS.filter((t) => role === "admin" || t.id !== "reports");
  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : "dashboard";

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
          <div className="min-w-48 flex-1">
            <h1 className="text-lg font-bold">🏪 {state.shop.name}</h1>
            <p className="text-xs text-slate-400">
              Shop Inventory &amp; Billing System
            </p>
          </div>

          <span
            className={
              mode === "supabase" && loading
                ? "rounded-full bg-slate-500/20 px-3 py-1 text-xs font-semibold text-slate-300"
                : mode === "supabase" && connected
                  ? "rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300"
                  : mode === "supabase"
                    ? "rounded-full bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-300"
                    : "rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300"
            }
            title={
              mode === "supabase" && loading
                ? "Connecting to your Supabase database…"
                : mode === "supabase" && connected
                  ? "Data is saved in your Supabase database"
                  : mode === "supabase"
                    ? "Supabase keys are set but the database could not be reached. Check .env.local and that schema.sql + seed.sql were run."
                    : "Demo data saved in this browser. Add Supabase keys in .env.local to connect the database."
            }
          >
            {mode === "supabase"
              ? loading
                ? "● Connecting…"
                : connected
                  ? "● Supabase connected"
                  : "● Supabase connection failed"
              : "● Demo mode"}
          </span>

          <div className="flex overflow-hidden rounded-lg ring-1 ring-slate-700">
            {(["admin", "cashier"] as Role[]).map((r) => (
              <button
                key={r}
                onClick={() => setRole(r)}
                className={
                  role === r
                    ? "bg-brand-600 px-3 py-1.5 text-sm font-semibold capitalize"
                    : "bg-slate-800 px-3 py-1.5 text-sm font-semibold capitalize text-slate-300 hover:bg-slate-700"
                }
              >
                {r}
              </button>
            ))}
          </div>

          {mode === "demo" && (
            <button
              onClick={() => {
                if (confirm("Reset all demo data back to the original shop?"))
                  resetDemo();
              }}
              className="text-xs font-medium text-slate-400 hover:text-white"
            >
              Reset demo data
            </button>
          )}
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-3">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={
                activeTab === t.id
                  ? "whitespace-nowrap rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-slate-900"
                  : "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
              }
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {syncError && (
        <div className="bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-700 print:hidden">
          ⚠️ {syncError}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6">
        {loading ? (
          <p className="py-16 text-center text-slate-500">Loading shop…</p>
        ) : (
          <>
            {activeTab === "dashboard" && <Dashboard />}
            {activeTab === "billing" && <Billing />}
            {activeTab === "products" && <Products />}
            {activeTab === "customers" && <Customers />}
            {activeTab === "sales" && <SalesHistory />}
            {activeTab === "reports" && <Reports />}
          </>
        )}
      </main>

      <footer className="pb-8 text-center text-xs text-slate-400 print:hidden">
        Built by Zeeshan Gul · Next.js + TypeScript + Tailwind + Supabase
      </footer>
    </div>
  );
}
