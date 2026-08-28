import { NextRequest, NextResponse } from "next/server";
import { parseIntent } from "@/lib/buyer/intent";
import { findRecommendations } from "@/lib/buyer/matcher";
import { getPrisma } from "@/lib/prisma";
import { createTestModeOrder, verifyPaymentSignature } from "@/lib/razorpay";

type BuyerVariantInput =
  | { name?: string; value?: string }
  | string
  | null
  | undefined;

type CartLineInput = {
  productId?: string;
  variant?: BuyerVariantInput;
  quantity?: number;
};

class BuyerInputError extends Error {}

function serializeProduct(product: {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  price: { toString(): string };
  currency: string;
  stock: number;
  variants: {
    name: string;
    value: string;
    available: boolean;
    stock: number;
  }[];
}) {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    price: product.price.toString(),
    currency: product.currency,
    stock: product.stock,
    variants: product.variants.map((variant) => ({
      name: variant.name,
      value: variant.value,
      available: variant.available,
      stock: variant.stock,
    })),
  };
}

function variantMatches(
  productVariants: {
    name: string;
    value: string;
    available: boolean;
    stock: number;
  }[],
  requestedVariant: BuyerVariantInput
) {
  if (!requestedVariant) {
    return null;
  }

  if (typeof requestedVariant === "string") {
    const normalized = requestedVariant.trim().toLowerCase();

    return (
      productVariants.find(
        (variant) =>
          variant.value.toLowerCase() === normalized ||
          `${variant.name} ${variant.value}`.toLowerCase() === normalized
      ) ?? null
    );
  }

  if (typeof requestedVariant === "object") {
    return (
      productVariants.find(
        (variant) =>
          variant.name === requestedVariant.name &&
          variant.value === requestedVariant.value
      ) ?? null
    );
  }

  return null;
}

function stockForSelection(product: { stock: number; variants: { name: string; value: string; available: boolean; stock: number }[] }, requestedVariant: BuyerVariantInput) {
  if (product.variants.length === 0) return { stock: product.stock, label: null };
  const selected = variantMatches(product.variants, requestedVariant);
  if (!selected) throw new BuyerInputError("Select an available variant before adding this product.");
  if (!selected.available || selected.stock <= 0) throw new BuyerInputError(`${selected.name} ${selected.value} is out of stock.`);
  return { stock: selected.stock, label: `${selected.name} ${selected.value}` };
}

function lineTotal(price: unknown, quantity: number) {
  const [whole = "0", fraction = ""] = String(price).split(".");
  const paise = BigInt(`${whole}${fraction.padEnd(2, "0").slice(0, 2)}`) * BigInt(quantity);
  const value = paise.toString().padStart(3, "0");
  return `${value.slice(0, -2)}.${value.slice(-2)}`;
}

function sumAmounts(amounts: string[]) {
  const paise = amounts.reduce((total, amount) => {
    const [whole = "0", fraction = ""] = amount.split(".");
    return total + BigInt(`${whole}${fraction.padEnd(2, "0").slice(0, 2)}`);
  }, BigInt(0));
  const value = paise.toString().padStart(3, "0");
  return `${value.slice(0, -2)}.${value.slice(-2)}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    const {
      merchantId,
      query,
      action,
      productId,
      quantity,
      variant,
    } = body as {
      merchantId?: string;
      query?: string;
      action?: string;
      productId?: string;
      quantity?: number;
      variant?: BuyerVariantInput;
    };

    if (!merchantId) {
      return NextResponse.json(
        { error: "merchantId required" },
        { status: 400 }
      );
    }

    const prisma = getPrisma();
    const merchant = await prisma.merchant.findUnique({ where: { id: merchantId }, select: { id: true } });
    if (!merchant) {
      return NextResponse.json({ error: "merchant not found" }, { status: 404 });
    }

    /*
     * ---------------------------------------------------------
     * SEARCH PRODUCTS
     * ---------------------------------------------------------
     */

    if (!action) {
      if (!query?.trim()) {
        return NextResponse.json(
          { error: "query required" },
          { status: 400 }
        );
      }

      const intent = parseIntent(query);

      const result = await findRecommendations(
        merchantId,
        intent
      );

      return NextResponse.json(result);
    }

    /*
     * ---------------------------------------------------------
     * VALIDATE PRODUCT
     * ---------------------------------------------------------
     *
     * This is the authoritative server-side check.
     *
     * The client must never trust its own:
     * - price
     * - stock
     * - variant availability
     * - quantity
     */

    if (action === "validate") {
      if (!productId) {
        return NextResponse.json(
          { error: "productId required" },
          { status: 400 }
        );
      }

      const requestedQty = Number(quantity ?? 1);

      if (
        !Number.isInteger(requestedQty) ||
        requestedQty <= 0
      ) {
        return NextResponse.json(
          { error: "quantity must be a positive integer" },
          { status: 400 }
        );
      }

      const product = await prisma.product.findFirst({
        where: {
          id: productId,
          merchantId,
        },
        include: {
          variants: true,
        },
      });

      if (!product) {
        return NextResponse.json(
          { error: "product not found for this merchant" },
          { status: 404 }
        );
      }

      let selection;
      try { selection = stockForSelection(product, variant); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "product is out of stock" }, { status: 400 }); }
      if (selection.stock <= 0) return NextResponse.json({ error: "product is out of stock" }, { status: 400 });
      if (requestedQty > selection.stock) {
        return NextResponse.json(
          {
            error: "insufficient stock",
            available: selection.stock,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        valid: true,
        product: { ...serializeProduct(product), stock: selection.stock },
        quantity: requestedQty,
      });
    }

    /*
     * ---------------------------------------------------------
     * SELECT PRODUCT
     * ---------------------------------------------------------
     *
     * Kept for compatibility with the previous implementation.
     */

    if (action === "select") {
      if (!productId) {
        return NextResponse.json(
          { error: "productId required" },
          { status: 400 }
        );
      }

      const product = await prisma.product.findFirst({
        where: {
          id: productId,
          merchantId,
        },
        include: {
          variants: true,
        },
      });

      if (!product) {
        return NextResponse.json(
          { error: "product not found for this merchant" },
          { status: 404 }
        );
      }

      let selection;
      try { selection = stockForSelection(product, variant); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "product out of stock" }, { status: 400 }); }

      return NextResponse.json({
        valid: true,
        product: { ...serializeProduct(product), stock: selection.stock },
      });
    }

    if (action === "approve") {
      const cart = body.cart as CartLineInput[] | undefined;
      if (!Array.isArray(cart) || cart.length === 0 || cart.length > 20) {
        return NextResponse.json({ error: "cart must contain between 1 and 20 items" }, { status: 400 });
      }

      const normalizedLines = cart.map((line) => ({
        productId: typeof line.productId === "string" ? line.productId : "",
        variant: line.variant,
        quantity: Number(line.quantity),
      }));
      if (normalizedLines.some((line) => !line.productId || !Number.isInteger(line.quantity) || line.quantity <= 0)) {
        return NextResponse.json({ error: "each cart item needs a product and positive whole-number quantity" }, { status: 400 });
      }

      const approved = await prisma.$transaction(async (transaction) => {
        const verifiedLines: { productId: string; quantity: number; variant: BuyerVariantInput; variantLabel: string | null; amount: string; currency: string }[] = [];
        const requestedByInventory = new Map<string, number>();
        for (const line of normalizedLines) {
          const product = await transaction.product.findFirst({ where: { id: line.productId, merchantId }, include: { variants: true } });
          if (!product) throw new BuyerInputError("A cart product no longer belongs to this merchant.");
          const selection = stockForSelection(product, line.variant);
          const inventoryKey = `${product.id}:${selection.label ?? "product"}`;
          const requested = (requestedByInventory.get(inventoryKey) ?? 0) + line.quantity;
          requestedByInventory.set(inventoryKey, requested);
          if (requested > selection.stock) throw new BuyerInputError(`Only ${selection.stock} unit(s) of ${selection.label ?? product.name} are currently available.`);
          verifiedLines.push({ productId: product.id, quantity: line.quantity, variant: line.variant, variantLabel: selection.label, amount: lineTotal(product.price, line.quantity), currency: product.currency });
        }
        const currency = verifiedLines[0].currency;
        if (verifiedLines.some((line) => line.currency !== currency)) throw new BuyerInputError("This demo checkout supports one currency per cart.");
        const record = await transaction.transaction.create({ data: { merchantId, productId: verifiedLines[0].productId, amount: sumAmounts(verifiedLines.map((line) => line.amount)), currency, status: "PENDING_APPROVAL" } });
        await transaction.auditEvent.create({ data: { merchantId, transactionId: record.id, eventType: "PURCHASE_REVIEW_CREATED", details: JSON.stringify({ cart: verifiedLines.map(({ productId, quantity, variant, amount }) => ({ productId, quantity, variant: variant ?? null, amount })) }) } });
        const updated = await transaction.transaction.update({ where: { id: record.id }, data: { status: "APPROVED" } });
        await transaction.auditEvent.create({ data: { merchantId, transactionId: record.id, eventType: "CUSTOMER_APPROVED_PURCHASE", details: "Customer explicitly approved purchase before Test Mode checkout." } });
        return updated;
      });

      try {
        const { keyId, order } = await createTestModeOrder(approved.amount.toString(), approved.currency, approved.id);
        await prisma.transaction.update({ where: { id: approved.id }, data: { razorpayOrderId: order.id } });
        await prisma.auditEvent.create({ data: { merchantId, transactionId: approved.id, eventType: "RAZORPAY_ORDER_CREATED", details: JSON.stringify({ razorpayOrderId: order.id, amount: approved.amount.toString(), currency: approved.currency, mode: "test" }) } });
        return NextResponse.json({ transaction: { id: approved.id, status: "APPROVED", amount: approved.amount.toString(), currency: approved.currency }, razorpayOrderId: order.id, razorpayKeyId: keyId });
      } catch (error) {
        await prisma.transaction.update({ where: { id: approved.id }, data: { status: "FAILED" } });
        await prisma.auditEvent.create({ data: { merchantId, transactionId: approved.id, eventType: "RAZORPAY_ORDER_FAILED", details: "Test Mode order could not be created." } });
        throw error;
      }
    }

    if (action === "verifyPayment") {
      const { transactionId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body as { transactionId?: string; razorpayOrderId?: string; razorpayPaymentId?: string; razorpaySignature?: string };
      if (![transactionId, razorpayOrderId, razorpayPaymentId, razorpaySignature].every((value) => typeof value === "string" && value)) return NextResponse.json({ error: "Incomplete Razorpay payment response." }, { status: 400 });
      const record = await prisma.transaction.findFirst({ where: { id: transactionId, merchantId, razorpayOrderId } });
      if (!record || record.status !== "APPROVED") return NextResponse.json({ error: "Payment cannot be verified for this transaction." }, { status: 400 });
      if (!verifyPaymentSignature(razorpayOrderId!, razorpayPaymentId!, razorpaySignature!)) {
        await prisma.transaction.update({ where: { id: record.id }, data: { status: "FAILED" } });
        await prisma.auditEvent.create({ data: { merchantId, transactionId: record.id, eventType: "RAZORPAY_SIGNATURE_FAILED", details: "Payment signature verification failed." } });
        return NextResponse.json({ error: "Payment verification failed. No payment was marked as paid." }, { status: 400 });
      }
      const paid = await prisma.transaction.update({ where: { id: record.id }, data: { status: "PAID", razorpayPaymentId } });
      await prisma.auditEvent.create({ data: { merchantId, transactionId: paid.id, eventType: "PAYMENT_VERIFIED", details: JSON.stringify({ razorpayOrderId, razorpayPaymentId }) } });
      return NextResponse.json({ transaction: { id: paid.id, status: paid.status, amount: paid.amount.toString(), currency: paid.currency, razorpayPaymentId } });
    }

    if (action === "paymentCancelled") {
      const transactionId = typeof body.transactionId === "string" ? body.transactionId : "";
      const record = await prisma.transaction.findFirst({ where: { id: transactionId, merchantId, status: "APPROVED" } });
      if (record) {
        await prisma.transaction.update({ where: { id: record.id }, data: { status: "FAILED" } });
        await prisma.auditEvent.create({ data: { merchantId, transactionId: record.id, eventType: "PAYMENT_CANCELLED", details: "Customer closed Razorpay Test Mode Checkout before payment." } });
      }
      return NextResponse.json({ ok: true });
    }

    /*
     * ---------------------------------------------------------
     * UNKNOWN ACTION
     * ---------------------------------------------------------
     */

    return NextResponse.json(
      { error: `unknown action: ${action}` },
      { status: 400 }
    );
  } catch (error) {
    console.error("Buyer API error:", error);

    if (error instanceof BuyerInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    const message = error instanceof Error && error.message.startsWith("Razorpay") ? error.message : "Something went wrong while processing the buyer request";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
