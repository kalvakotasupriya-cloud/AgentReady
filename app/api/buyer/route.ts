import { NextRequest, NextResponse } from "next/server";
import { parseIntent } from "@/lib/buyer/intent";
import { findRecommendations } from "@/lib/buyer/matcher";
import { getPrisma } from "@/lib/prisma";

type BuyerVariantInput = { name?: string; value?: string } | string | null | undefined;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { merchantId, query, action, productId, quantity, variant } = body as { merchantId?: string; query?: string; action?: string; productId?: string; quantity?: number; variant?: BuyerVariantInput };
  if (!merchantId) return NextResponse.json({ error: "merchantId required" }, { status: 400 });

  if (action === "select") {
    if (!productId) return NextResponse.json({ error: "productId required" }, { status: 400 });
    const prisma = getPrisma();
    const product = await prisma.product.findUnique({ where: { id: productId }, include: { variants: true } });
    if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });
    if (product.stock <= 0) return NextResponse.json({ error: "product out of stock" }, { status: 400 });
    if (variant && typeof variant === "object") {
      const requestedVariant = product.variants.find((entry) => entry.name === variant.name && entry.value === variant.value);
      if (!requestedVariant) return NextResponse.json({ error: "requested variant not found" }, { status: 400 });
      if (!requestedVariant.available) return NextResponse.json({ error: "requested variant is unavailable" }, { status: 400 });
    }
    return NextResponse.json({ product: { id: product.id, name: product.name, brand: product.brand, category: product.category, price: product.price.toString(), currency: product.currency, stock: product.stock, variants: product.variants.map((v) => ({ name: v.name, value: v.value, available: v.available })) } });
  }

  if (action === "validate") {
    if (!productId) return NextResponse.json({ error: "productId required" }, { status: 400 });
    const requestedQty = Number(quantity ?? 1);
    if (!Number.isFinite(requestedQty) || requestedQty <= 0) return NextResponse.json({ error: "quantity must be greater than zero" }, { status: 400 });
    const prisma = getPrisma();
    const product = await prisma.product.findUnique({ where: { id: productId }, include: { variants: true } });
    if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });
    if (product.stock <= 0) return NextResponse.json({ error: "product out of stock" }, { status: 400 });
    if (requestedQty > product.stock) return NextResponse.json({ error: "insufficient stock", available: product.stock }, { status: 400 });
    if (variant) {
      const requestedVariant = typeof variant === "string"
        ? product.variants.find((entry) => entry.value.toLowerCase() === variant.toLowerCase() || `${entry.name} ${entry.value}`.toLowerCase() === variant.toLowerCase())
        : product.variants.find((entry) => entry.name === variant.name && entry.value === variant.value);
      if (!requestedVariant) return NextResponse.json({ error: "requested variant not found" }, { status: 400 });
      if (!requestedVariant.available) return NextResponse.json({ error: "requested variant is unavailable" }, { status: 400 });
    }
    return NextResponse.json({ product: { id: product.id, name: product.name, brand: product.brand, category: product.category, price: product.price.toString(), currency: product.currency, stock: product.stock, variants: product.variants.map((v) => ({ name: v.name, value: v.value, available: v.available })) } });
  }

  if (!query) return NextResponse.json({ error: "query required" }, { status: 400 });
  const intent = parseIntent(query);
  const result = await findRecommendations(merchantId, intent);
  return NextResponse.json(result);
}
