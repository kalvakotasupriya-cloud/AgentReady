import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { BuyerIntent, BuyerRecommendation, BuyerResult } from "./types";

const TYPE_ALIASES: Record<string, string[]> = {
  shoes: ["running shoes", "running shoe", "shoe", "shoes", "sneaker", "sneakers", "footwear"],
  bottle: ["water bottle", "bottle"],
  umbrella: ["umbrella"],
  lamp: ["desk lamp", "lamp"],
  mat: ["yoga mat", "mat"],
  charger: ["wireless charger", "charger"],
  socks: ["socks", "sock"],
  bag: ["tote", "bag", "canvas tote"],
  planner: ["planner", "weekly planner"],
  "plant stand": ["plant stand", "stand"],
  coffee: ["pour-over", "pour over", "coffee set", "coffee"],
  travel: ["travel", "traveler"],
};

function normalizeText(value: string | null | undefined) {
  return (value ?? "").toLowerCase();
}

export function describeProductTypeMatch(product: { name?: string | null; category?: string | null; description?: string | null; variants?: { name?: string | null; value?: string | null }[] }) {
  const text = [product.name, product.category, product.description, ...(product.variants ?? []).flatMap((variant) => [variant.name, variant.value])].join(" ").toLowerCase();
  for (const [canonical, aliases] of Object.entries(TYPE_ALIASES)) {
    if (aliases.some((alias) => text.includes(alias.toLowerCase()))) {
      return canonical;
    }
  }
  return null;
}

type ProductLike = {
  name?: string | null;
  category?: string | null;
  description?: string | null;
  variants?: { name?: string | null; value?: string | null; available?: boolean; stock?: number }[];
  price: number | string | { toString(): string };
  stock: number;
};

export function productMatchesIntent(intent: BuyerIntent, product: ProductLike) {
  const productText = [product.name, product.category, product.description, ...(product.variants ?? []).flatMap((variant) => [variant.name, variant.value])].join(" ").toLowerCase();
  const intentTokens = new Set(intent.keywords.map((word) => word.toLowerCase()));
  const requestedVariant = intent.variant?.toLowerCase();

  if (intent.category) {
    const canonicalType = describeProductTypeMatch(product);
    if (!canonicalType || canonicalType !== intent.category) {
      return false;
    }
  }

  const hasKeywordMatch = intent.keywords.some((word) => productText.includes(word.toLowerCase()));
  const hasNameCategoryMatch = [product.name, product.category].some((value) => value && intentTokens.has(normalizeText(value).replace(/\s+/g, ""))) || false;
  const hasVariantMatch = !!(requestedVariant && (product.variants ?? []).some((variant) => {
    const name = normalizeText(variant.name);
    const value = normalizeText(variant.value);
    const variantText = `${name} ${value}`;
    return variantText.includes(requestedVariant);
  }));

  return hasKeywordMatch || hasNameCategoryMatch || hasVariantMatch || !!(intent.category && describeProductTypeMatch(product) === intent.category);
}

export function scoreProductRelevance(intent: BuyerIntent, product: ProductLike) {
  const productText = [product.name, product.category, product.description, ...(product.variants ?? []).flatMap((variant) => [variant.name, variant.value])].join(" ").toLowerCase();
  let score = 0;
  let relevant = false;

  if (intent.category) {
    const match = describeProductTypeMatch(product);
    if (match === intent.category) {
      score += 60;
      relevant = true;
    }
  }

  if (intent.keywords.length) {
    const keywordScore = intent.keywords.reduce((total, word) => total + (productText.includes(word.toLowerCase()) ? 1 : 0), 0);
    score += keywordScore * 20;
    if (keywordScore > 0) relevant = true;
  }

  if (intent.variant) {
    const variantMatch = (product.variants ?? []).some((variant) => {
      const combined = `${variant.name ?? ""} ${variant.value ?? ""}`.toLowerCase();
      return combined.includes(intent.variant!.toLowerCase());
    });
    if (variantMatch) {
      score += 25;
      relevant = true;
    }
  }

  const price = Number(product.price);
  if (intent.maxPrice !== undefined && price < intent.maxPrice) score += 15;
  if (intent.maxPrice !== undefined && price <= intent.maxPrice) score += 5;
  if (intent.minPrice !== undefined && price >= intent.minPrice) score += 10;
  if (intent.minPrice !== undefined && price > intent.minPrice) score += 5;

  if (product.stock > 0 || (product.variants ?? []).some((variant) => variant.available && (variant.stock ?? 0) > 0)) score += 5;

  return { score, relevant };
}

export async function findRecommendations(merchantId: string, intent: BuyerIntent): Promise<BuyerResult> {
  const prisma = getPrisma();
  const where: Prisma.ProductWhereInput = { merchantId, OR: [{ stock: { gt: 0 } }, { variants: { some: { available: true, stock: { gt: 0 } } } }] };

  if (intent.maxPrice !== undefined) {
    if (intent.maxPrice === 0) {
      (where as Prisma.ProductWhereInput).price = { gt: 0 };
    } else {
      (where as Prisma.ProductWhereInput).price = { lte: intent.maxPrice };
    }
  }

  if (intent.minPrice !== undefined) {
    const existing = ((where as Prisma.ProductWhereInput).price ?? {}) as Prisma.DecimalFilter | undefined;
    (where as Prisma.ProductWhereInput).price = ({ ...(existing as object), gte: intent.minPrice } as Prisma.DecimalFilter);
  }

  const candidates = await prisma.product.findMany({ where, include: { variants: true }, take: 50, orderBy: { createdAt: "desc" } });

  const relevant = candidates
    .map((product) => ({ product, ...scoreProductRelevance(intent, product) }))
    .filter(({ product, relevant }) => {
      if (product.stock <= 0 && !product.variants.some((variant) => variant.available && variant.stock > 0)) return false;
      const price = Number(product.price);
      if (price <= 0) return false;
      if (intent.maxPrice !== undefined && price > intent.maxPrice) return false;
      if (intent.minPrice !== undefined && price < intent.minPrice) return false;
      return relevant;
    })
    .sort((a, b) => b.score - a.score);

  const recommendations: BuyerRecommendation[] = relevant.slice(0, 3).map(({ product }) => {
    const variants = product.variants.map((variant) => ({
      name: variant.name,
      value: variant.value,
      available: variant.available,
      stock: variant.stock,
    }));
    const reasons: string[] = [];
    if (intent.category) {
      reasons.push(`Matches your ${intent.category} request`);
    }

    if (intent.maxPrice !== undefined && Number(product.price) < intent.maxPrice) reasons.push(`Is within your INR ${intent.maxPrice} budget`);
    if (intent.minPrice !== undefined && Number(product.price) >= intent.minPrice) reasons.push(`Meets your minimum price requirement`);
    if (intent.variant && (product.variants ?? []).some((variant) => `${variant.name ?? ""} ${variant.value ?? ""}`.toLowerCase().includes(intent.variant!.toLowerCase()))) {
      reasons.push(`Has your requested variant (${intent.variant})`);
    }
    if (intent.keywords.length) {
      reasons.push("Matches your product keywords");
    }

    const explanation = reasons.length ? reasons.join(", ") + "." : "Matches your request based on catalog attributes.";
    return {
      productId: product.id,
      name: product.name,
      brand: product.brand,
      category: product.category,
      price: product.price.toString(),
      currency: product.currency,
      stock: product.variants.length ? 0 : product.stock,
      variants,
      explanation,
    };
  });

  const clarification = (!intent.keywords.length && !intent.category && intent.maxPrice === undefined && !intent.variant)
    ? "I can help. What are you looking for, and what's your budget?"
    : undefined;

  return { intent, recommendations, clarification };
}
