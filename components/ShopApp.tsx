"use client";

// App shell: header (shop name, mode indicator, role switcher) + tabs.

import { useEffect, useState } from "react";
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
  const { state, role, setRole, mode, connected, loading, syncError, clearSyncError, resetDemo } = useShop();
  const [tab, setTab] = useState<TabId>("dashboard");

  // Cashier never sees the Reports tab.
  const visibleTabs = TABS.filter((t) => role === "admin" || t.id !== "reports");
  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : "dashboard";

  // Hash-based tabs (#billing, #products, …): clicking a tab updates the
  // hash, refresh restores the tab from the hash, and Back/Forward switch
  // tabs instead of leaving the app.
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.replace("#", "") as TabId;
      setTab(TABS.some((t) => t.id === id) ? id : "dashboard");
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // Cashier landing on #reports falls back to the dashboard.
  useEffect(() => {
    if (role !== "admin" && tab === "reports") {
      window.history.replaceState(null, "", "#dashboard");
      setTab("dashboard");
    }
  }, [role, tab]);

  function selectTab(id: TabId) {
    setTab(id);
    if (window.location.hash !== `#${id}`) window.location.hash = id;
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold [overflow-wrap:anywhere]" title={state.shop.name}>🏪 {state.shop.name}</h1>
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
                aria-pressed={role === r}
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
              onClick={() => selectTab(t.id)}
              aria-current={activeTab === t.id ? "page" : undefined}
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
        <div className="flex items-center justify-center gap-3 bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-700 print:hidden">
          <span className="min-w-0 [overflow-wrap:anywhere]">⚠️ {syncError}</span>
          <button
            onClick={clearSyncError}
            aria-label="Dismiss error"
            title="Dismiss"
            className="rounded px-1 font-bold leading-none hover:bg-red-100"
          >
            ×
          </button>
        </div>
      )}

      <main className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6">
        {loading ? (
          <p className="py-16 text-center text-slate-500">Loading shop…</p>
        ) : mode === "supabase" && !connected ? (
          <div className="mx-auto max-w-md rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
            <p className="font-bold text-slate-900">
              Could not load your shop from Supabase
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Your saved data is safe in the database — this is only a
              connection problem. Check your internet, then try again.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Try again
            </button>
          </div>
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
