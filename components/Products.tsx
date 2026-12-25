"use client";

import { useMemo, useState } from "react";
import { newId, rs } from "@/lib/format";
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

  const visible = state.products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      p.name.toLowerCase().includes(search.toLowerCase())
  );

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
      costPrice: String(p.costPrice),
      salePrice: String(p.salePrice),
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
    setFormError(null);
    setSaving(true);
    try {
      await saveProduct({
        id: editing?.id ?? newId("p"),
        name: form.name.trim(),
        category: form.category.trim() || "General",
        costPrice: Number(form.costPrice) || 0,
        salePrice: Number(form.salePrice) || 0,
        stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
        unit: form.unit,
        lowStockLimit: Math.max(0, Math.floor(Number(form.lowStockLimit) || 0)),
      });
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
          className="min-w-48 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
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
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3 text-slate-500">{p.category}</td>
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
                    {p.stock} {p.unit}
                  </span>
                </td>
                {isAdmin && (
                  <td className="px-4 py-3">
                    <button
                      onClick={() => openEdit(p)}
                      className="mr-2 font-semibold text-brand-700 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete ${p.name}?`)) deleteProduct(p.id);
                      }}
                      className="font-semibold text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  No products found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showForm && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submit}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold">
              {editing ? "Edit product" : "Add product"}
            </h2>
            <input
              required
              placeholder="Product name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputClass}
              />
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
              <input
                type="number"
                min="0"
                placeholder="Cost price (Rs.)"
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className={inputClass}
              />
              <input
                type="number"
                min="0"
                required
                placeholder="Sale price (Rs.)"
                value={form.salePrice}
                onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                className={inputClass}
              />
              <input
                type="number"
                min="0"
                placeholder="Stock quantity"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className={inputClass}
              />
              <input
                type="number"
                min="0"
                placeholder="Low-stock limit"
                value={form.lowStockLimit}
                onChange={(e) => setForm({ ...form, lowStockLimit: e.target.value })}
                className={inputClass}
              />
            </div>
            {formError && (
              <p className="text-sm font-medium text-red-600">{formError}</p>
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
