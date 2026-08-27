import type { AuditSeverity } from "./readiness";

export type SemanticFinding = { type: string; productId?: string; severity: AuditSeverity; problem: string; whyItMatters: string; recommendedFix: string };
export type SemanticAnalysis = { available: boolean; findings: SemanticFinding[]; message: string };

// AI findings are restricted to these severities for this integration.
const severities = new Set<AuditSeverity>(["LOW", "MEDIUM", "HIGH"]);
const allowedTypes = new Set(["WEAK_DESCRIPTION", "MISSING_ATTRIBUTE", "AMBIGUOUS_PRODUCT", "VARIANT_AMBIGUITY", "OTHER"]);
const boundedText = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 500 ? value.trim() : null;

export function parseSemanticAnalysis(payload: unknown, productIds: Set<string>): SemanticFinding[] | null {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { findings?: unknown }).findings)) return null;
  const findings = (payload as { findings: unknown[] }).findings;
  if (findings.length > 30) return null;
  const result: SemanticFinding[] = [];
  for (const finding of findings) {
    if (!finding || typeof finding !== "object") return null;
    const item = finding as Record<string, unknown>;
    const type = typeof item.type === "string" ? item.type : undefined;
    const problem = boundedText(item.problem);
    const whyItMatters = boundedText(item.whyItMatters);
    const recommendedFix = boundedText(item.recommendedFix);
    if (!type || !allowedTypes.has(type)) return null;
    if (!problem || !whyItMatters || !recommendedFix || !severities.has(item.severity as AuditSeverity)) return null;
    if (item.productId !== undefined && (typeof item.productId !== "string" || !productIds.has(item.productId))) return null;
    result.push({ type, productId: item.productId as string | undefined, severity: item.severity as AuditSeverity, problem, whyItMatters, recommendedFix });
  }
  return result;
}

export async function analyzeSemantics(products: { id: string }[]): Promise<SemanticAnalysis> {
  const url = process.env.AI_AUDITOR_API_URL;
  const apiKey = process.env.AI_AUDITOR_API_KEY;
  const model = process.env.AI_AUDITOR_MODEL;
  if (!url || !apiKey || !model) return { available: false, findings: [], message: "AI semantic analysis unavailable: the server-side AI auditor is not configured." };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, temperature: 0, response_format: { type: "json_object" }, messages: [
        { role: "system", content: "You audit product catalog semantics. Return JSON only: {findings:[{productId?,severity,problem,whyItMatters,recommendedFix}]}. Do not score. Report only genuine ambiguity, insufficient semantic descriptions, or hard-to-distinguish products." },
        { role: "user", content: JSON.stringify(products) },
      ] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { available: false, findings: [], message: "AI semantic analysis unavailable: the provider did not accept the request." };
    const body = await response.json() as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (!content) return { available: false, findings: [], message: "AI semantic analysis unavailable: the provider returned no structured result." };
    const findings = parseSemanticAnalysis(JSON.parse(content), new Set(products.map((product) => product.id)));
    if (!findings) return { available: false, findings: [], message: "AI semantic analysis unavailable: the provider returned invalid structured JSON." };
    return { available: true, findings, message: findings.length ? "AI semantic analysis completed." : "AI semantic analysis completed with no additional findings." };
  } catch {
    return { available: false, findings: [], message: "AI semantic analysis unavailable." };
  }
}
