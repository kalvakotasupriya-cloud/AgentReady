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
  variants: {
    name: string;
    value: string;
    available: boolean;
    stock: number;
  }[];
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

type PaymentTransaction = {
  id: string;
  status: "APPROVED" | "PAID";
  amount: string;
  currency: string;
  razorpayPaymentId?: string;
};

type RazorpayCheckout = { open: () => void; on: (event: string, callback: () => void) => void };
type RazorpayConstructor = new (options: { key: string; amount: number; currency: string; name: string; description: string; order_id: string; handler: (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void; modal: { ondismiss: () => void } }) => RazorpayCheckout;

export default function AIBuyer({
  merchantId,
}: {
  merchantId: string;
}) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [clarification, setClarification] = useState<string | undefined>();
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [quantityErrors, setQuantityErrors] = useState<Record<string, string>>({});
  const [paymentTransaction, setPaymentTransaction] = useState<PaymentTransaction | null>(null);

  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({});

  async function findProducts() {
    setError(null);
    setLoading(true);
    setClarification(undefined);
    setRecs([]);

    try {
      const res = await fetch("/api/buyer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          merchantId,
          query,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data?.error ?? "Unknown error");
        return;
      }

      if (data.clarification) {
        setClarification(data.clarification);
      }

      setRecs(data.recommendations ?? []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : String(err);

      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function validateProductForAdd(
    id: string,
    quantity = 1,
    variant?: string | null
  ) {
    setError(null);
    setLoading(true);

    try {
      const body: Record<string, unknown> = {
        merchantId,
        action: "validate",
        productId: id,
        quantity,
      };

      if (variant) {
        body.variant = variant;
      }

      const res = await fetch("/api/buyer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error ?? "Unable to validate product");
      }

      return data.product as Recommendation;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : String(err);

      setError(msg);

      return null;
    } finally {
      setLoading(false);
    }
  }

  async function addToCart(
    product: Recommendation,
    quantity: number,
    variant: string | null
  ) {
    setPaymentTransaction(null);
    const validated = await validateProductForAdd(
      product.productId,
      quantity,
      variant
    );

    if (!validated) {
      return;
    }

    setCart((current) => {
      const key = variant ?? "default";

      const existing = current.find(
        (item) =>
          item.productId === product.productId &&
          (item.variant ?? "default") === key
      );

      if (existing) {
        const newQuantity =
          existing.quantity + quantity;

        if (newQuantity > validated.stock) {
          setError(
            `Only ${validated.stock} item(s) are currently in stock.`
          );

          return current;
        }

        return current.map((item) =>
          item.productId === product.productId &&
          (item.variant ?? "default") === key
            ? {
                ...item,
                quantity: newQuantity,
                unitPrice: Number(validated.price),
                stock: validated.stock,
              }
            : item
        );
      }

      return [
        ...current,
        {
          productId: product.productId,
          name: product.name,
          brand: product.brand,
          variant,
          quantity,
          unitPrice: Number(validated.price),
          currency: validated.currency,
          stock: validated.stock,
        },
      ];
    });
  }

  async function handleVariantChange(
    product: Recommendation,
    selectedVariant: string
  ) {
    if (!selectedVariant) {
      return;
    }

    setSelectedVariants((current) => ({
      ...current,
      [product.productId]: selectedVariant,
    }));

    await addToCart(
      product,
      1,
      selectedVariant
    );
  }

  async function updateCartQuantity(
    item: CartItem,
    quantity: number
  ) {
    setPaymentTransaction(null);
    const key = cartItemKey(item);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > item.stock) return;

    const validated = await validateProductForAdd(
      item.productId,
      quantity,
      item.variant
    );

    if (!validated) {
      return;
    }

    setCart((current) =>
      current.map((entry) =>
        entry.productId === item.productId &&
        (entry.variant ?? "default") ===
          (item.variant ?? "default")
          ? {
              ...entry,
              quantity,
              unitPrice: Number(validated.price),
              stock: validated.stock,
            }
          : entry
      )
    );
    setQuantityDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    setQuantityErrors((current) => { const next = { ...current }; delete next[key]; return next; });
  }

  function removeFromCart(item: CartItem) {
    setPaymentTransaction(null);
    const key = cartItemKey(item);
    setQuantityDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    setQuantityErrors((current) => { const next = { ...current }; delete next[key]; return next; });
    setCart((current) =>
      current.filter(
        (entry) =>
          !(
            entry.productId === item.productId &&
            (entry.variant ?? "default") ===
              (item.variant ?? "default")
          )
      )
    );
  }

  const cartTotal = cart.reduce(
    (sum, item) =>
      sum + item.unitPrice * item.quantity,
    0
  );
  const cartItemCount = cart.reduce((total, item) => total + item.quantity, 0);
  const hasInvalidQuantity = Object.keys(quantityErrors).length > 0;

  function cartItemKey(item: CartItem) {
    return `${item.productId}-${item.variant ?? "default"}`;
  }

  function updateQuantityLocally(item: CartItem, value: string) {
    const key = cartItemKey(item);
    setPaymentTransaction(null);
    setQuantityDrafts((current) => ({ ...current, [key]: value }));

    let validationError: string | null = null;
    if (value.trim() === "") validationError = "Quantity is required.";
    else if (!/^\d+$/.test(value)) validationError = "Quantity must be a positive whole number.";
    else {
      const quantity = Number(value);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) validationError = "Quantity must be at least 1.";
      else if (quantity > item.stock) validationError = item.variant
        ? `Only ${item.stock} units of ${item.variant} are available.`
        : `Only ${item.stock} units are available.`;
      else {
        setCart((current) => current.map((entry) => cartItemKey(entry) === key ? { ...entry, quantity } : entry));
      }
    }

    setQuantityErrors((current) => {
      const next = { ...current };
      if (validationError) next[key] = validationError;
      else delete next[key];
      return next;
    });
  }

  function validateQuantityOnBlur(item: CartItem) {
    const key = cartItemKey(item);
    const value = quantityDrafts[key] ?? String(item.quantity);
    if (!quantityErrors[key]) void updateCartQuantity(item, Number(value));
  }

  async function loadRazorpay() {
    if ((window as Window & { Razorpay?: RazorpayConstructor }).Razorpay) return (window as Window & { Razorpay?: RazorpayConstructor }).Razorpay!;
    return new Promise<RazorpayConstructor | null>((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve((window as Window & { Razorpay?: RazorpayConstructor }).Razorpay ?? null);
      script.onerror = () => resolve(null);
      document.body.appendChild(script);
    });
  }

  async function recordCancellation(transactionId: string) {
    await fetch("/api/buyer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ merchantId, action: "paymentCancelled", transactionId }) });
  }

  async function approvePurchase() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/buyer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchantId,
          action: "approve",
          cart: cart.map((item) => ({ productId: item.productId, variant: item.variant, quantity: item.quantity })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Unable to create Razorpay Test Mode checkout");
      const Razorpay = await loadRazorpay();
      if (!Razorpay) {
        await recordCancellation(data.transaction.id);
        throw new Error("Razorpay Checkout could not load. No payment was completed.");
      }
      let paymentSubmitted = false;
      const checkout = new Razorpay({
        key: data.razorpayKeyId, amount: Math.round(Number(data.transaction.amount) * 100), currency: data.transaction.currency,
        name: "AgentReady", description: "Test Mode demo payment", order_id: data.razorpayOrderId,
        handler: async (response) => {
          paymentSubmitted = true;
          try {
            const verify = await fetch("/api/buyer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ merchantId, action: "verifyPayment", transactionId: data.transaction.id, razorpayOrderId: response.razorpay_order_id, razorpayPaymentId: response.razorpay_payment_id, razorpaySignature: response.razorpay_signature }) });
            const verified = await verify.json();
            if (!verify.ok) throw new Error(verified?.error ?? "Payment verification failed.");
            setPaymentTransaction(verified.transaction as PaymentTransaction);
          } catch (verifyError: unknown) { setError(verifyError instanceof Error ? verifyError.message : String(verifyError)); }
        },
        modal: { ondismiss: () => { if (!paymentSubmitted) { void recordCancellation(data.transaction.id); setError("Payment cancelled. No payment was marked as paid."); } } },
      });
      checkout.on("payment.failed", () => { void recordCancellation(data.transaction.id); setError("Payment failed. No payment was marked as paid."); });
      checkout.open();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      {/* HEADER */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          AI Buyer
        </h2>

        <div className="text-right text-sm text-slate-600"><p>A bounded, deterministic shopping assistant (no AI API used).</p><p className="mt-1 font-semibold text-sky-800">Cart: {cartItemCount} item{cartItemCount === 1 ? "" : "s"}</p></div>
      </div>

      {/* SEARCH */}
      <div className="mt-4 flex gap-2">
        <input
          value={query}
          onChange={(e) =>
            setQuery(e.target.value)
          }
          onKeyDown={(e) => {
            if (e.key === "Enter" && query.trim()) {
              findProducts();
            }
          }}
          placeholder="Describe what you need, e.g. 'running shoes under ₹5000'"
          className="flex-1 rounded-md border px-3 py-2"
        />

        <button
          disabled={
            loading || !query.trim()
          }
          onClick={findProducts}
          className="rounded-md bg-sky-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading
            ? "Searching…"
            : "Find products"}
        </button>
      </div>

      {/* CLARIFICATION */}
      {clarification && (
        <p className="mt-3 text-sm text-slate-700">
          {clarification}
        </p>
      )}

      {/* ERROR */}
      {error && (
        <p className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {/* RECOMMENDATIONS */}
      <div className="mt-4 space-y-3">
        {recs.length === 0 &&
          !loading &&
          !clarification && (
            <p className="text-sm text-slate-600">
              No matching products found.
            </p>
          )}

        {recs.map((r) => {
          const purchasableVariants = r.variants.filter(
            (variant) => variant.available && variant.stock > 0
          );

          const selectedVariant =
            selectedVariants[r.productId] ?? "";

          const hasVariants =
            r.variants.length > 0;

          return (
            <article
              key={r.productId}
              className="rounded-lg border border-slate-200 p-4"
            >
              <div className="flex items-start justify-between gap-4">
                {/* PRODUCT INFO */}
                <div className="flex-1">
                  <h3 className="font-semibold">
                    {r.name}
                  </h3>

                  <p className="text-sm text-slate-600">
                    {r.brand ?? "Unknown brand"}{" "}
                    •{" "}
                    {r.category ?? "Uncategorized"}
                  </p>

                  <p className="mt-2 font-bold">
                    {r.currency === "INR"
                      ? "₹"
                      : r.currency}{" "}
                    {r.price}
                  </p>

                  {hasVariants && (
                    <div className="mt-2 text-sm text-slate-600">
                      <p className="font-medium text-slate-700">Available variants:</p>
                      <ul className="mt-1 space-y-1">
                        {r.variants.map((variant) => {
                          const inStock = variant.available && variant.stock > 0;
                          return <li key={`${variant.name}-${variant.value}`}>
                            <span aria-hidden="true">○ </span>{variant.name} {variant.value} — {inStock ? `${variant.stock} available` : "Out of stock"}
                          </li>;
                        })}
                      </ul>
                      {selectedVariant && (() => {
                        const selected = r.variants.find((variant) => `${variant.name} ${variant.value}` === selectedVariant);
                        return selected ? <p className="mt-2 font-medium text-emerald-700">Selected: {selectedVariant}<br />Available: {selected.stock}</p> : null;
                      })()}
                    </div>
                  )}

                  {!hasVariants && (
                    <p className="text-sm text-slate-600">Available: {r.stock}</p>
                  )}

                  <p className="mt-2 text-sm text-slate-700">
                    {r.explanation}
                  </p>
                </div>

                {/* PRODUCT ACTION */}
                <div className="min-w-[220px]">
                  {hasVariants ? (
                    <>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Select variant
                      </label>

                      <select
                        value={selectedVariant}
                        onChange={(e) =>
                          handleVariantChange(
                            r,
                            e.target.value
                          )
                        }
                        disabled={
                          purchasableVariants.length ===
                          0 || loading
                        }
                        className="w-full rounded-md border px-2 py-2 text-sm"
                      >
                        <option value="">
                          Select size
                        </option>

                        {purchasableVariants.map(
                          (variant, idx) => (
                            <option
                              key={`${variant.name}-${variant.value}-${idx}`}
                              value={`${variant.name} ${variant.value}`}
                            >
                              {variant.name} {variant.value} — {variant.stock} available
                            </option>
                          )
                        )}
                      </select>

                      {selectedVariant && (
                        <p className="mt-2 text-sm font-medium text-emerald-700">
                          ✓ Added to cart
                        </p>
                      )}

                      {purchasableVariants.length ===
                        0 && (
                        <p className="mt-2 text-sm text-rose-600">
                          No available variants.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-slate-600">
                        Available to purchase
                      </p>

                      <button
                        disabled={
                          loading ||
                          r.stock <= 0
                        }
                        onClick={() =>
                          addToCart(
                            r,
                            1,
                            null
                          )
                        }
                        className="mt-3 w-full rounded-md bg-emerald-600 px-3 py-2 text-white disabled:opacity-50"
                      >
                        {r.stock > 0
                          ? "Add to cart"
                          : "Out of stock"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* SHOPPING CART */}
      <div className="mt-6">
        <div className="flex items-center justify-between"><h3 className="text-md font-semibold">Shopping Cart</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{cartItemCount} item{cartItemCount === 1 ? "" : "s"}</span></div>

        {cart.length === 0 && (
          <p className="text-sm text-slate-600">
            Your cart is empty.
          </p>
        )}

        <div className="mt-3 space-y-3">
          {cart.map((item) => (
            <div
              key={`${item.productId}-${
                item.variant ?? "default"
              }`}
              className="flex items-center justify-between rounded-lg border p-3"
            >
              {/* CART PRODUCT */}
              <div>
                <p className="font-medium">{item.name}</p>

                <p className="text-sm text-slate-600">
                  {item.brand ?? "Unknown brand"}{" "}
                  •{" "}
                  {item.variant ?? "Default"}
                </p>

                <p className="text-sm">
                  Unit: {item.currency}{" "}
                  {item.unitPrice.toFixed(2)}
                </p>

                <p className="text-sm text-slate-600">
                  Available: {item.stock}
                </p>
              </div>

              {/* CART CONTROLS */}
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-1">
                  <button type="button" aria-label={`Decrease ${item.name} quantity`} disabled={loading || item.quantity <= 1} onClick={() => updateCartQuantity(item, item.quantity - 1)} className="rounded-md border px-2 py-1 text-sm disabled:opacity-40">−</button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={quantityDrafts[cartItemKey(item)] ?? String(item.quantity)}
                    onChange={(event) => updateQuantityLocally(item, event.target.value)}
                    onBlur={() => validateQuantityOnBlur(item)}
                    aria-invalid={Boolean(quantityErrors[cartItemKey(item)])}
                    className={`w-20 rounded-md border px-2 py-1 text-sm ${quantityErrors[cartItemKey(item)] ? "border-rose-500" : ""}`}
                  />
                  <button type="button" aria-label={`Increase ${item.name} quantity`} disabled={loading || item.quantity >= item.stock} onClick={() => updateCartQuantity(item, item.quantity + 1)} className="rounded-md border px-2 py-1 text-sm disabled:opacity-40">+</button>

                  <button
                    onClick={() =>
                      removeFromCart(item)
                    }
                    className="text-sm text-rose-600"
                  >
                    Remove
                  </button>
                </div>

                <p className="font-semibold">{quantityErrors[cartItemKey(item)] ? "Subtotal unavailable until quantity is corrected." : <>Subtotal: {item.currency} {(item.unitPrice * item.quantity).toFixed(2)}</>}</p>
                {quantityErrors[cartItemKey(item)] && <p className="max-w-xs text-right text-sm font-medium text-rose-700">{quantityErrors[cartItemKey(item)]}</p>}
              </div>
            </div>
          ))}
        </div>

        {/* PURCHASE REVIEW */}
        {cart.length > 0 && (
          <div className="mt-4 rounded-lg border bg-slate-50 p-4">
            <h4 className="font-semibold">
              Purchase Review
            </h4>

            <p className="mt-2 text-sm text-slate-700">Review the exact cart contents, then explicitly approve the purchase before opening Razorpay Test Mode Checkout.</p>

            <ul className="mt-3 space-y-2">
              {cart.map((item) => (
                <li
                  key={`${item.productId}-${
                    item.variant ?? "default"
                  }`}
                  className="text-sm"
                >
                  {quantityErrors[cartItemKey(item)] ? <>Quantity invalid — line total unavailable.</> : <>{item.name}
                  {item.variant
                    ? ` — ${item.variant}`
                    : ""}
                  {" — "}
                  {item.currency}{" "}
                  {item.unitPrice.toFixed(2)}
                  {" × "}
                  {item.quantity}
                  {" = "}
                  {item.currency}{" "}
                  {(
                    item.unitPrice *
                    item.quantity
                  ).toFixed(2)}</>}
                </li>
              ))}
            </ul>

            <p className="mt-3 font-bold">{hasInvalidQuantity ? "Total unavailable until all quantities are corrected." : <>Total: {cart[0].currency} {cartTotal.toFixed(2)}</>}</p>

            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p className="font-semibold">Customer approval required</p><p className="mt-1">Approval creates a Razorpay Test Mode order from server-validated catalog data, then opens checkout.</p></div>

            <div className="mt-3">
              <button
                className="rounded-md bg-sky-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
                disabled={loading || paymentTransaction !== null || hasInvalidQuantity}
                onClick={approvePurchase}
              >
                {loading ? "Preparing Test Mode checkout…" : paymentTransaction ? "Payment successful" : "Approve purchase & pay in Test Mode"}
              </button>

              <p className="mt-2 text-xs text-slate-500">
                Razorpay Test Mode only. The final amount and payment verification happen on the server.
              </p>
            </div>

            {paymentTransaction && <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><p className="font-semibold">Payment successful — server verified</p><p className="mt-2">Transaction {paymentTransaction.id}: <span className="font-semibold">{paymentTransaction.status}</span> — {paymentTransaction.currency} {paymentTransaction.amount}</p><p className="mt-1 text-xs">Razorpay payment ID: {paymentTransaction.razorpayPaymentId}</p></div>}
          </div>
        )}
      </div>
    </section>
  );
}
