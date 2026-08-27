import type { BuyerIntent } from "./types.ts";

const STOPWORDS = new Set([
  "i",
  "need",
  "want",
  "something",
  "for",
  "under",
  "around",
  "about",
  "the",
  "a",
  "an",
  "to",
  "in",
  "my",
  "this",
  "with",
  "and",
  "at",
  "is",
  "of",
  "or",
  "be",
  "me",
  "my",
  "please",
]);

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

function normalizeIntentCategory(raw: string): string | undefined {
  const lower = raw.toLowerCase();
  for (const [canonical, aliases] of Object.entries(TYPE_ALIASES)) {
    if (aliases.some((alias) => lower.includes(alias))) return canonical;
  }
  return undefined;
}

export function parseIntent(raw: string): BuyerIntent {
  const text = (raw || "").trim();
  const lower = text.toLowerCase();
  const intent: BuyerIntent = { raw: text, keywords: [] };

  if (/₹|rs\b|inr\b/.test(lower)) intent.currency = "INR";

  const num = (s: string) => {
    const n = Number(s.replace(/[,₹\s]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  };

  const maxMatch = lower.match(/(?:under|below|less than|up to|maximum|at most)\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)/i);
  if (maxMatch) intent.maxPrice = num(maxMatch[1]);
  const minMatch = lower.match(/(?:over|above|more than|at least|minimum|min)\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)/i);
  if (minMatch) intent.minPrice = num(minMatch[1]);
  const aroundMatch = lower.match(/(?:around|about)\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)/i);
  if (aroundMatch && intent.maxPrice === undefined && intent.minPrice === undefined) intent.maxPrice = num(aroundMatch[1]);

  const qtyMatch = lower.match(/(\d+)\s*(?:pcs|pieces|pair|pairs|x|qty|quantity)/i);
  if (qtyMatch) intent.quantity = Number(qtyMatch[1]);

  const sizeMatch = lower.match(/size\s*(?:is\s*)?([a-z0-9-]+)/i);
  if (sizeMatch) intent.variant = `Size ${sizeMatch[1].toUpperCase()}`;
  const colorMatch = lower.match(/(?:color|colour)\s*(?:is\s*)?([a-z]+)/i);
  if (colorMatch) intent.variant = intent.variant ? `${intent.variant}, Color ${colorMatch[1]}` : `Color ${colorMatch[1]}`;

  intent.category = normalizeIntentCategory(lower);

  const tokens = lower.replace(/[₹,]/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
  for (const t of tokens) {
    if (STOPWORDS.has(t)) continue;
    if (/^\d+$/.test(t)) continue;
    if (/(size|color|colour|under|below|around|about|need|want|something|maximum|minimum|at|most|less|than|more|than|up|to|above|over|below)/.test(t)) continue;
    intent.keywords.push(t);
  }

  if (intent.category && !intent.keywords.includes(intent.category)) {
    intent.keywords.push(intent.category);
  }

  return intent;
}
