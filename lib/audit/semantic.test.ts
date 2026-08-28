import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { analyzeSemantics, parseSemanticAnalysis } from "./semantic";
import { evaluateCatalog, type AuditableProduct, type AuditablePolicy } from "./readiness";

const product: AuditableProduct = { id: "p1", name: "Sage Green Yoga Mat", description: "Non-slip natural-rubber yoga mat for everyday home practice.", category: "Fitness", brand: "Flexnest", price: 1499, currency: "INR", stock: 12, variants: [{ name: "Length", value: "183cm", available: true, stock: 12 }] };
const policies: AuditablePolicy[] = [
  { type: "SHIPPING", content: "Delivery across India in 3 to 5 business days. Charges shown at checkout." },
  { type: "RETURN", content: "Unused products in original condition are eligible for return within 7 days. Refunds follow approved cancellations." },
];

test("parseSemanticAnalysis rejects malformed structures", () => {
  assert.equal(parseSemanticAnalysis({ findings: [{ severity: "HIGH", problem: "x" }] }, new Set(["p1"])), null);
  assert.equal(parseSemanticAnalysis("not json", new Set(["p1"])), null);
});

test("analyzeSemantics returns available=true for a valid provider response", async () => {
  const prev = { url: process.env.AI_AUDITOR_API_URL, key: process.env.AI_AUDITOR_API_KEY, model: process.env.AI_AUDITOR_MODEL };
  process.env.AI_AUDITOR_API_URL = "https://example.test/ai";
  process.env.AI_AUDITOR_API_KEY = "test-key";
  process.env.AI_AUDITOR_MODEL = "gpt-test";

  const fakeContent = JSON.stringify({ findings: [{ type: "WEAK_DESCRIPTION", productId: "p1", severity: "HIGH", problem: "Short desc", whyItMatters: "AI may confuse items", recommendedFix: "Expand description with material." }] });
  const oldFetch = globalThis.fetch;
  // mock fetch
  // @ts-expect-error - mocking global fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: fakeContent } }] }) });

  const semantic = await analyzeSemantics([product]);
  assert.equal(semantic.available, true);
  assert.equal(semantic.findings.length, 1);
  assert.equal(semantic.findings[0].problem, "Short desc");

  // restore
  globalThis.fetch = oldFetch;
  process.env.AI_AUDITOR_API_URL = prev.url; process.env.AI_AUDITOR_API_KEY = prev.key; process.env.AI_AUDITOR_MODEL = prev.model;
});

test("analyzeSemantics handles provider returning malformed JSON gracefully", async () => {
  const prev = { url: process.env.AI_AUDITOR_API_URL, key: process.env.AI_AUDITOR_API_KEY, model: process.env.AI_AUDITOR_MODEL };
  process.env.AI_AUDITOR_API_URL = "https://example.test/ai";
  process.env.AI_AUDITOR_API_KEY = "test-key";
  process.env.AI_AUDITOR_MODEL = "gpt-test";

  const oldFetch = globalThis.fetch;
  // provider returns non-JSON content string
  // @ts-expect-error - mocking global fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "not-json" } }] }) });

  const semantic = await analyzeSemantics([product]);
  assert.equal(semantic.available, false);

  globalThis.fetch = oldFetch;
  process.env.AI_AUDITOR_API_URL = prev.url; process.env.AI_AUDITOR_API_KEY = prev.key; process.env.AI_AUDITOR_MODEL = prev.model;
});

test("analyzeSemantics handles provider failure", async () => {
  const prev = { url: process.env.AI_AUDITOR_API_URL, key: process.env.AI_AUDITOR_API_KEY, model: process.env.AI_AUDITOR_MODEL };
  process.env.AI_AUDITOR_API_URL = "https://example.test/ai";
  process.env.AI_AUDITOR_API_KEY = "test-key";
  process.env.AI_AUDITOR_MODEL = "gpt-test";

  const oldFetch = globalThis.fetch;
  // @ts-expect-error - mocking global fetch
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });

  const semantic = await analyzeSemantics([product]);
  assert.equal(semantic.available, false);

  globalThis.fetch = oldFetch;
  process.env.AI_AUDITOR_API_URL = prev.url; process.env.AI_AUDITOR_API_KEY = prev.key; process.env.AI_AUDITOR_MODEL = prev.model;
});

test("missing API key returns unavailable and deterministic scoring unchanged", async () => {
  const prev = { url: process.env.AI_AUDITOR_API_URL, key: process.env.AI_AUDITOR_API_KEY, model: process.env.AI_AUDITOR_MODEL };
  delete process.env.AI_AUDITOR_API_URL; delete process.env.AI_AUDITOR_API_KEY; delete process.env.AI_AUDITOR_MODEL;
  const semantic = await analyzeSemantics([product]);
  process.env.AI_AUDITOR_API_URL = prev.url; process.env.AI_AUDITOR_API_KEY = prev.key; process.env.AI_AUDITOR_MODEL = prev.model;
  assert.equal(semantic.available, false);
  assert.equal(evaluateCatalog([product], policies).overallScore, 100);
});

test("AI findings do not alter deterministic score computation", async () => {
  // mock analyzeSemantics to return a finding but evaluateCatalog should be unchanged
  const oldFetch = globalThis.fetch;
  const fakeContent = JSON.stringify({ findings: [{ type: "WEAK_DESCRIPTION", productId: "p1", severity: "HIGH", problem: "Short desc", whyItMatters: "AI may confuse items", recommendedFix: "Expand description with material." }] });
  // @ts-expect-error - mocking global fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: fakeContent } }] }) });
  const semantic = await analyzeSemantics([product]);
  assert.equal(semantic.available, true);
  // deterministic score remains the same
  assert.equal(evaluateCatalog([product], policies).overallScore, 100);
  globalThis.fetch = oldFetch;
});

test("no client-side code exposes the AI API key env var", () => {
  const appDir = path.join(process.cwd(), "app");
  function walk(dir: string): string[] {
    const results: string[] = [];
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) results.push(...walk(p));
      else results.push(p);
    }
    return results;
  }
  const files = walk(appDir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts") || f.endsWith(".jsx") || f.endsWith(".js"));
  for (const file of files) {
    const txt = fs.readFileSync(file, "utf8");
    assert.equal(txt.includes("AI_AUDITOR_API_KEY"), false, `Found AI_AUDITOR_API_KEY in ${file}`);
  }
});
