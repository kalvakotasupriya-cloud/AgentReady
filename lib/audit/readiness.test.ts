import assert from "node:assert/strict";
import test from "node:test";
import { analyzeSemantics, parseSemanticAnalysis } from "./semantic.ts";
import { evaluateCatalog, type AuditablePolicy, type AuditableProduct } from "./readiness.ts";

const product: AuditableProduct = { id: "p1", name: "Sage Green Yoga Mat", description: "Non-slip natural-rubber yoga mat for everyday home practice.", category: "Fitness", brand: "Flexnest", price: 1499, currency: "INR", stock: 12, variants: [{ name: "Length", value: "183cm", available: true, stock: 12 }] };
const policies: AuditablePolicy[] = [
  { type: "SHIPPING", content: "Delivery across India in 3 to 5 business days. Charges shown at checkout." },
  { type: "RETURN", content: "Unused products in original condition are eligible for return within 7 days. Refunds follow approved cancellations." },
];

test("complete catalog receives a high deterministic score", () => {
  const report = evaluateCatalog([product], policies);
  assert.equal(report.overallScore, 100);
  assert.equal(report.issues.length, 0);
});

test("missing description, category, and brand reduce discoverability", () => {
  const report = evaluateCatalog([{ ...product, description: null, category: null, brand: null }], policies);
  assert.ok(report.categories.find((category) => category.category === "PRODUCT_DISCOVERABILITY")!.score < 20);
});

test("missing stock creates a transaction readiness issue", () => {
  const report = evaluateCatalog([{ ...product, stock: null }], policies);
  assert.ok(report.issues.some((entry) => entry.category === "TRANSACTION_READINESS" && entry.type === "STOCK"));
});

test("incomplete variants reduce transaction and interpretability scores", () => {
  const report = evaluateCatalog([{ ...product, variants: [{ name: null, value: "Blue", available: null, stock: null }] }], policies);
  assert.ok(report.categories.find((category) => category.category === "TRANSACTION_READINESS")!.score < 20);
  assert.ok(report.categories.find((category) => category.category === "AI_INTERPRETABILITY")!.score < 20);
});

test("missing merchant policies reduce fulfillment and policy scores", () => {
  const report = evaluateCatalog([product], []);
  assert.ok(report.categories.find((category) => category.category === "FULFILLMENT_CLARITY")!.score < 20);
  assert.ok(report.categories.find((category) => category.category === "POLICY_CLARITY")!.score < 20);
});

test("AI unavailability does not prevent deterministic auditing", async () => {
  const previous = { url: process.env.AI_AUDITOR_API_URL, key: process.env.AI_AUDITOR_API_KEY, model: process.env.AI_AUDITOR_MODEL };
  delete process.env.AI_AUDITOR_API_URL; delete process.env.AI_AUDITOR_API_KEY; delete process.env.AI_AUDITOR_MODEL;
  const semantic = await analyzeSemantics([product]);
  process.env.AI_AUDITOR_API_URL = previous.url; process.env.AI_AUDITOR_API_KEY = previous.key; process.env.AI_AUDITOR_MODEL = previous.model;
  assert.equal(semantic.available, false);
  assert.equal(evaluateCatalog([product], policies).overallScore, 100);
});

test("malformed AI JSON is safely rejected", () => {
  assert.equal(parseSemanticAnalysis({ findings: [{ severity: "HIGH", problem: "x" }] }, new Set(["p1"])), null);
  assert.equal(parseSemanticAnalysis("not json", new Set(["p1"])), null);
});

test("repeated deterministic audits keep prior reports unchanged", () => {
  const first = evaluateCatalog([product], policies);
  const second = evaluateCatalog([{ ...product, description: null }], policies);
  assert.equal(first.overallScore, 100);
  assert.notEqual(second.overallScore, first.overallScore);
});
