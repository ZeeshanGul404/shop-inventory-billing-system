"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  byName,
  matchesSearch,
  MAX_NAME_LENGTH,
  MAX_PRICE,
  MAX_STOCK,
  moneyInputValue,
  newId,
  normalizeSearch,
  pluralUnit,
  rs,
} from "@/lib/format";
import { useShop } from "@/lib/ShopContext";
import type { Product } from "@/lib/types";

const emptyForm = {
  name: "",
  category: "Grocery",
  costPrice: "",
  salePrice: "",
  stock: "",
  unit: "piece",
  lowStockLimit: "5",
};

export default function Products() {
  const { state, role, saveProduct, deleteProduct } = useShop();
  const isAdmin = role === "admin";
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [editing, setEditing] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(state.products.map((p) => p.category)))],
    [state.products]
  );

  const visible = state.products
    .filter(
      (p) =>
        (category === "All" || p.category === category) &&
        matchesSearch(p.name, search)
    )
    .sort(byName);

  // Modal behaviour: focus moves into the dialog on open, Tab cycles
  // inside it, Escape closes.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!showForm) return;
    const form = formRef.current;
    const focusables = () =>
      Array.from(
        form?.querySelectorAll<HTMLElement>(
          'input, select, button:not([disabled])'
        ) ?? []
      );
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowForm(false);
      if (e.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showForm]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setForm({
      name: p.name,
      category: p.category,
      // Round float32 DB values (33.33000183) to clean 2dp for editing.
      costPrice: moneyInputValue(p.costPrice),
      salePrice: moneyInputValue(p.salePrice),
      stock: String(p.stock),
      unit: p.unit,
      lowStockLimit: String(p.lowStockLimit),
    });
    setFormError(null);
    setShowForm(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!form.name.trim()) return setFormError("Product name is required.");
    if (form.name.trim().length > MAX_NAME_LENGTH) {
      return setFormError(
        `Product name is too long (${MAX_NAME_LENGTH} characters maximum). Shorten it and try again.`
      );
    }
    if (form.category.trim().length > MAX_NAME_LENGTH) {
      return setFormError(
        `Category is too long (${MAX_NAME_LENGTH} characters maximum).`
      );
    }
    if (!(Number(form.salePrice) > 0)) {
      return setFormError("Sale price must be more than Rs. 0.");
    }
    if (Number(form.costPrice) < 0) {
      return setFormError("Cost price cannot be negative.");
    }
    if (Number(form.costPrice) > MAX_PRICE || Number(form.salePrice) > MAX_PRICE) {
      return setFormError(`Price cannot be more than ${rs(MAX_PRICE)}.`);
    }
    if (Number(form.stock) > MAX_STOCK || Number(form.lowStockLimit) > MAX_STOCK) {
      return setFormError(
        `Stock cannot be more than ${MAX_STOCK.toLocaleString("en-PK")}.`
      );
    }
    const duplicate = state.products.find(
      (p) =>
        p.id !== editing?.id &&
        normalizeSearch(p.name) === normalizeSearch(form.name)
    );
    if (duplicate) {
      return setFormError(
        `A product named "${duplicate.name}" already exists. Edit that one instead of adding a duplicate.`
      );
    }
    setFormError(null);
    setSaving(true);
    try {
      await saveProduct(
        {
          id: editing?.id ?? newId("p"),
          name: form.name.trim(),
          category: form.category.trim() || "General",
          costPrice: Number(form.costPrice) || 0,
          salePrice: Number(form.salePrice) || 0,
          stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
          unit: form.unit,
          lowStockLimit: Math.max(0, Math.floor(Number(form.lowStockLimit) || 0)),
        },
        // Stock the form opened with: edits apply as a delta against
        // fresh DB stock, never overwriting sales made meanwhile.
        editing?.stock
      );
      setShowForm(false);
    } catch (err) {
      // Keep the form open with the typed values so nothing is lost.
      setFormError(
        err instanceof Error ? err.message : "Product could not be saved."
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products…"
          aria-label="Search products"
          className="min-w-48 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {isAdmin && (
          <button
            onClick={openAdd}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            + Add product
          </button>
        )}
      </div>

      {!isAdmin && (
        <p className="text-sm text-slate-500">
          Cashier view: cost prices are hidden and products cannot be changed.
        </p>
      )}

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Category</th>
              {isAdmin && <th className="px-4 py-3">Cost</th>}
              <th className="px-4 py-3">Sale price</th>
              <th className="px-4 py-3">Stock</th>
              {isAdmin && <th className="px-4 py-3">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((p) => (
              <tr key={p.id}>
                <td className="max-w-56 px-4 py-3 font-medium [overflow-wrap:anywhere]" title={p.name}>{p.name}</td>
                <td className="max-w-40 px-4 py-3 text-slate-500 [overflow-wrap:anywhere]">{p.category}</td>
                {isAdmin && <td className="px-4 py-3">{rs(p.costPrice)}</td>}
                <td className="px-4 py-3">{rs(p.salePrice)}</td>
                <td className="px-4 py-3">
                  <span
                    className={
                      p.stock === 0
                        ? "rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700"
                        : p.stock <= p.lowStockLimit
                          ? "rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700"
                          : "rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700"
                    }
                  >
                    {p.stock} {pluralUnit(p.stock, p.unit)}
                  </span>
                </td>
                {isAdmin && (
                  <td className="px-4 py-3">
                    <button
                      onClick={() => openEdit(p)}
                      aria-label={`Edit ${p.name}`}
                      title={`Edit ${p.name}`}
                      className="mr-2 font-semibold text-brand-700 hover:underline"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete ${p.name}?`)) deleteProduct(p.id);
                      }}
                      aria-label={`Delete ${p.name}`}
                      title={`Delete ${p.name}`}
                      className="font-semibold text-red-600 hover:underline"
                    >
                      🗑️ Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td
                  colSpan={isAdmin ? 6 : 4}
                  className="px-4 py-6 text-center text-slate-400"
                >
                  No products found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showForm && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowForm(false);
          }}
        >
          <form
            ref={formRef}
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-label={editing ? "Edit product" : "Add product"}
            className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold">
              {editing ? "Edit product" : "Add product"}
            </h2>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Product name
              </span>
              <input
                required
                placeholder="Product name"
                maxLength={MAX_NAME_LENGTH + 1}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Category
                </span>
                <input
                  placeholder="Category"
                  maxLength={MAX_NAME_LENGTH + 1}
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Unit
                </span>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className={inputClass}
                >
                  <option>piece</option>
                  <option>kg</option>
                  <option>litre</option>
                  <option>pack</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Cost price (Rs.)
                </span>
                <input
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Cost price (Rs.)"
                  value={form.costPrice}
                  onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Sale price (Rs.)
                </span>
                <input
                  type="number"
                  min="0.01"
                  max={MAX_PRICE}
                  step="0.01"
                  inputMode="decimal"
                  required
                  placeholder="Sale price (Rs.)"
                  value={form.salePrice}
                  onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Stock quantity
                </span>
                <input
                  type="number"
                  min="0"
                  max={MAX_STOCK}
                  step="1"
                  inputMode="numeric"
                  placeholder="Stock quantity"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Low-stock limit
                </span>
                <input
                  type="number"
                  min="0"
                  max={MAX_STOCK}
                  step="1"
                  inputMode="numeric"
                  placeholder="Low-stock limit"
                  value={form.lowStockLimit}
                  onChange={(e) => setForm({ ...form, lowStockLimit: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            {formError && (
              <p className="min-w-0 text-sm font-medium text-red-600 [overflow-wrap:anywhere]">{formError}</p>
            )}
            <div className="flex gap-2 pt-2">
              <button
                disabled={saving}
                className="flex-1 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                {saving ? "Saving…" : "Save product"}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
