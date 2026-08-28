import type { AuditIssue, CatalogAudit } from "@/generated/prisma/client";
import AIBuyer from "./ai-buyer-client";

type StoredSummary = { categories?: { category: string; label: string; score: number; maximumScore: number; passedChecks: string[]; failedChecks: string[]; explanation: string; recommendedFix: string | null }[]; semantic?: { available: boolean; message: string } };

function summaryOf(value: unknown): StoredSummary {
  return value && typeof value === "object" ? value as StoredSummary : {};
}

function severityClass(severity: string) {
  return { CRITICAL: "bg-rose-100 text-rose-900", HIGH: "bg-orange-100 text-orange-900", MEDIUM: "bg-amber-100 text-amber-900", LOW: "bg-slate-100 text-slate-700" }[severity] ?? "bg-slate-100 text-slate-700";
}

export function AgentReadiness({ audit, merchantId }: { audit: (CatalogAudit & { issues: AuditIssue[] }) | null; merchantId: string }) {
  if (!audit) return <><section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-semibold">5. Agent Readiness</h2><p className="mt-2 text-sm text-slate-600">Could an AI buyer understand this catalog well enough to recommend products and safely prepare a purchase?</p><p className="mt-4 text-sm text-slate-500">Run the deterministic audit to show the score and issues. This never approves autonomous payments.</p></section><AIBuyer merchantId={merchantId} /></>;
  const summary = summaryOf(audit.summary);
  const counts = ["CRITICAL", "HIGH", "MEDIUM"].map((severity) => [severity, audit.issues.filter((issue) => issue.severity === severity).length] as const);
  const passed = summary.categories?.reduce((total, category) => total + category.passedChecks.length, 0) ?? 0;
  return <>
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">5. Agent Readiness</h2><p className="mt-1 max-w-2xl text-sm text-slate-600">Could an AI buyer understand this product well enough to recommend it and safely prepare a purchase?</p></div><p className="text-3xl font-bold text-sky-800">{audit.overallScore} <span className="text-base text-slate-500">/ 100</span></p></div>
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{summary.categories?.map((category) => <article key={category.category} className="rounded-lg border border-slate-200 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{category.label}</p><p className="mt-2 text-xl font-bold">{category.score} <span className="text-sm text-slate-500">/ {category.maximumScore}</span></p><p className="mt-2 text-xs text-slate-600">{category.explanation}</p></article>)}</div>
    <div className="mt-5 flex flex-wrap gap-2 text-sm">{counts.map(([severity, count]) => <span key={severity} className={`rounded-full px-3 py-1 font-semibold ${severityClass(severity)}`}>{severity[0] + severity.slice(1).toLocaleLowerCase()} {count}</span>)}<span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">Passed {passed}</span></div>
    <div className="mt-4 space-y-2">
      <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 font-semibold">Deterministic audit completed. Numeric scores use deterministic rules only.</p>
      {!summary.semantic?.available ? (
        <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">Optional AI semantic analysis not configured. This is not an error.</p>
      ) : (
        <p className="rounded-md bg-sky-50 p-3 text-sm text-sky-700">{summary.semantic?.message}</p>
      )}
    </div>
    {summary.semantic?.available && <div className="mt-4">
      <p className="text-sm text-slate-600">AI semantic analysis completed for {new Set(audit.issues.filter((i) => i.category === "AI_INTERPRETABILITY" && i.productId).map((i) => i.productId)).size} products.</p>
      <h3 className="mt-3 text-sm font-semibold">AI Semantic Findings</h3>
      <div className="mt-3 space-y-3">{audit.issues.filter((issue) => issue.category === "AI_INTERPRETABILITY").map((issue) => { const [problem, why] = issue.description.split("\n\nWhy it matters: "); return <article key={issue.id} className="rounded-lg border border-slate-200 p-4"><span className={`rounded px-2 py-1 text-xs font-bold ${severityClass(issue.severity)}`}>{issue.severity}</span><p className="mt-2 text-sm text-slate-700"><span className="font-medium">Product:</span> {issue.productId ?? "(catalog-level)"}</p><h3 className="mt-3 font-semibold">{problem}</h3><p className="mt-2 text-sm text-slate-600"><span className="font-medium text-slate-700">Why it matters:</span> {why}</p>{issue.suggestedFix && <p className="mt-2 text-sm text-slate-700"><span className="font-medium">Recommended fix:</span> {issue.suggestedFix}</p>}</article>; })}</div>
    </div>}
    <div className="mt-5 space-y-3">{audit.issues.map((issue) => { const [problem, why] = issue.description.split("\n\nWhy it matters: "); return <article key={issue.id} className="rounded-lg border border-slate-200 p-4"><span className={`rounded px-2 py-1 text-xs font-bold ${severityClass(issue.severity)}`}>{issue.severity}</span><h3 className="mt-3 font-semibold">{problem}</h3><p className="mt-2 text-sm text-slate-600"><span className="font-medium text-slate-700">Why it matters:</span> {why}</p>{issue.suggestedFix && <p className="mt-2 text-sm text-slate-700"><span className="font-medium">Recommended fix:</span> {issue.suggestedFix}</p>}</article>; })}</div>
    </section>
    <AIBuyer merchantId={merchantId} />
  </>;
}
