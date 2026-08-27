"use client";

import React, { useState } from "react";

type Recommendation = {
  productId: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  price: string;
  currency: string;
  stock: number;
  variants: { name: string; value: string; available: boolean }[];
  explanation: string;
};

type CartItem = {
  productId: string;
  name: string;
  brand?: string | null;
  variant?: string | null;
  quantity: number;
  unitPrice: number;
  currency: string;
  stock: number;
};

export default function AIBuyer({ merchantId }: { merchantId: string }) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [clarification, setClarification] = useState<string | undefined>();
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function findProducts() {
    setError(null);
    setLoading(true);
    setClarification(undefined);
    setRecs([]);
    try {
      const res = await fetch("/api/buyer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ merchantId, query }) });
      const data = await res.json();
      if (!res.ok) { setError(data?.error ?? "Unknown error"); return; }
      if (data.clarification) setClarification(data.clarification);
      setRecs(data.recommendations ?? []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally { setLoading(false); }
  }

  async function validateProductForAdd(id: string, quantity = 1, variant?: string | null) {
    setError(null);
    setLoading(true);
    try {
      const body: Record<string, unknown> = { merchantId, action: "validate", productId: id, quantity };
      if (variant) body.variant = variant;
      const res = await fetch("/api/buyer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { throw new Error(data?.error ?? "Unknown error"); }
      return data.product as Recommendation;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      return null;
    } finally { setLoading(false); }
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">AI Buyer</h2>
        <p className="text-sm text-slate-600">A bounded, deterministic shopping assistant (no AI API used).</p>
      </div>
      <div className="mt-4 flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Describe what you need, e.g. 'running shoes under ₹5000'" className="flex-1 rounded-md border px-3 py-2" />
        <button disabled={loading || !query.trim()} onClick={findProducts} className="rounded-md bg-sky-600 px-4 py-2 text-white disabled:opacity-50">{loading ? "Searching…" : "Find products"}</button>
      </div>
      {clarification && <p className="mt-3 text-sm text-slate-700">{clarification}</p>}
      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}

      <div className="mt-4 space-y-3">
        {recs.length === 0 && !loading && !clarification && <p className="text-sm text-slate-600">No matching products found.</p>}
        {recs.map((r) => {
          const availableVariants = r.variants.filter((variant) => variant.available);
          return (
            <article key={r.productId} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3 className="font-semibold">{r.name}</h3>
                  <p className="text-sm text-slate-600">{r.brand} • {r.category}</p>
                  <p className="mt-2 font-bold">₹ {r.price}</p>
                  <p className="text-sm text-slate-600">Stock: {r.stock}</p>
                  <p className="text-sm text-slate-600">Variants: {r.variants.map((variant) => `${variant.name}: ${variant.value}${variant.available ? "" : " (unavailable)"}`).join(", ")}</p>
                  <p className="mt-2 text-sm text-slate-700">{r.explanation}</p>
                </div>
                <div className="min-w-[220px]">
                  <div className="flex items-center gap-2">
                    <select id={`variant-${r.productId}`} className="rounded-md border px-2 py-1 text-sm" defaultValue={availableVariants[0]?.value ?? ""} disabled={availableVariants.length === 0}>
                      {availableVariants.length ? availableVariants.map((variant, idx) => <option key={`${variant.name}-${variant.value}-${idx}`} value={`${variant.name} ${variant.value}`}>{variant.name}: {variant.value}</option>) : <option value="">No available variants</option>}
                    </select>
                    <input type="number" min={1} defaultValue={1} id={`qty-${r.productId}`} className="w-20 rounded-md border px-2 py-1 text-sm" />
                  </div>
                  <button onClick={async () => {
                    const qtyEl = document.getElementById(`qty-${r.productId}`) as HTMLInputElement | null;
                    const qty = qtyEl ? Number(qtyEl.value || 1) : 1;
                    const varEl = document.getElementById(`variant-${r.productId}`) as HTMLSelectElement | null;
                    const selectedVariant = varEl ? varEl.value : null;
                    const validated = await validateProductForAdd(r.productId, qty, selectedVariant);
                    if (!validated) return;
                    setCart((current) => {
                      const key = selectedVariant ?? "default";
                      const existing = current.find((item) => item.productId === r.productId && (item.variant ?? "default") === key);
                      if (existing) {
                        return current.map((item) => item.productId === r.productId && (item.variant ?? "default") === key ? { ...item, quantity: item.quantity + qty, unitPrice: Number(validated.price), stock: validated.stock } : item);
                      }
                      return [...current, { productId: r.productId, name: r.name, brand: r.brand, variant: selectedVariant ?? null, quantity: qty, unitPrice: Number(validated.price), currency: validated.currency, stock: validated.stock }];
                    });
                  }} className="mt-3 w-full rounded-md bg-emerald-600 px-3 py-2 text-white">Add to cart</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-6">
        <h3 className="text-md font-semibold">Shopping Cart</h3>
        {cart.length === 0 && <p className="text-sm text-slate-600">Your cart is empty.</p>}
        <div className="mt-3 space-y-3">
          {cart.map((item) => (
            <div key={`${item.productId}-${item.variant ?? "default"}`} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="text-sm text-slate-600">{item.brand} • {item.variant ?? "Default"}</p>
                <p className="text-sm">Unit: {item.currency} {item.unitPrice.toFixed(2)}</p>
                <p className="text-sm text-slate-600">Stock: {item.stock}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  <input type="number" min={1} value={item.quantity} onChange={async (event) => {
                    const qty = Math.max(1, Number(event.target.value || 1));
                    const validated = await validateProductForAdd(item.productId, qty, item.variant);
                    if (!validated) return;
                    setCart((current) => current.map((entry) => entry.productId === item.productId && (entry.variant ?? "default") === (item.variant ?? "default") ? { ...entry, quantity: qty, unitPrice: Number(validated.price), stock: validated.stock } : entry));
                  }} className="w-20 rounded-md border px-2 py-1 text-sm" />
                  <button onClick={() => setCart((current) => current.filter((entry) => !(entry.productId === item.productId && (entry.variant ?? "default") === (item.variant ?? "default"))))} className="text-sm text-rose-600">Remove</button>
                </div>
                <p className="font-semibold">Subtotal: {item.currency} {(item.unitPrice * item.quantity).toFixed(2)}</p>
              </div>
            </div>
          ))}
        </div>

        {cart.length > 0 && <div className="mt-4 rounded-lg border p-4 bg-slate-50">
          <h4 className="font-semibold">Purchase Review</h4>
          <p className="text-sm text-slate-700 mt-2">Review your items. Customer approval required before any payment.</p>
          <ul className="mt-3 space-y-2">
            {cart.map((item) => <li key={`${item.productId}-${item.variant ?? "default"}`} className="text-sm">{item.name} — {item.currency} {item.unitPrice.toFixed(2)} × {item.quantity} = {item.currency} {(item.unitPrice * item.quantity).toFixed(2)}</li>)}
          </ul>
          <p className="mt-3 font-bold">Total: {cart[0].currency} {cart.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0).toFixed(2)}</p>
          <div className="mt-3">
            <button className="rounded-md bg-sky-600 px-4 py-2 text-white">Continue to checkout (payment disabled)</button>
          </div>
        </div>}
      </div>
    </section>
  );
}
