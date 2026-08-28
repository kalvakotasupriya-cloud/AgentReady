"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { analyzeSemantics } from "@/lib/audit/semantic";
import { evaluateCatalog, type AuditablePolicy, type AuditableProduct, type ReadinessIssue } from "@/lib/audit/readiness";
import { getPrisma } from "@/lib/prisma";

export async function runCatalogAudit(formData: FormData) {
  const merchantId = String(formData.get("merchantId") ?? "");
  if (!merchantId) redirect("/?auditError=Select%20a%20merchant%20before%20running%20an%20audit.");

  const prisma = getPrisma();
  const merchant = await prisma.merchant.findUnique({
    where: { id: merchantId },
    include: { products: { include: { variants: true } }, policies: true },
  });
  if (!merchant) redirect("/?auditError=That%20merchant%20is%20no%20longer%20available.");

  const products: AuditableProduct[] = merchant.products.map((product) => ({
    id: product.id,
    name: product.name,
    description: product.description,
    category: product.category,
    brand: product.brand,
    price: Number(product.price),
    currency: product.currency,
    stock: product.stock,
    variants: product.variants.map((variant) => ({ name: variant.name, value: variant.value, available: variant.available, stock: variant.stock })),
  }));
  const policies: AuditablePolicy[] = merchant.policies.map((policy) => ({ type: policy.type, content: policy.content }));
  const report = evaluateCatalog(products, policies);
  const semantic = await analyzeSemantics(products);
  const mapType = (t: string | undefined) => {
    switch (t) {
      case "WEAK_DESCRIPTION": return "DESCRIPTION";
      case "MISSING_ATTRIBUTE": return "OTHER";
      case "AMBIGUOUS_PRODUCT": return "DISCOVERABILITY";
      case "VARIANT_AMBIGUITY": return "VARIANT";
      default: return "OTHER";
    }
  };

  // Do not create a placeholder AI_INTERPRETABILITY issue when semantic analysis is unavailable.
  // This preserves deterministic scoring and ensures no synthetic issues affect counts.
  const semanticIssues: ReadinessIssue[] = semantic.available
    ? semantic.findings.map((finding) => ({ category: "AI_INTERPRETABILITY", type: mapType(finding.type), severity: finding.severity, productId: finding.productId, problem: finding.problem, whyItMatters: finding.whyItMatters, recommendedFix: finding.recommendedFix, deduction: 0 }))
    : [];
  const issues = [...report.issues, ...semanticIssues];
  const scores = Object.fromEntries(report.categories.map((category) => [category.category, category.score])) as Record<string, number>;

  await prisma.$transaction(async (transaction) => transaction.catalogAudit.create({
    data: {
      merchantId,
      overallScore: report.overallScore,
      productDiscoverabilityScore: scores.PRODUCT_DISCOVERABILITY,
      transactionReadinessScore: scores.TRANSACTION_READINESS,
      fulfillmentClarityScore: scores.FULFILLMENT_CLARITY,
      policyClarityScore: scores.POLICY_CLARITY,
      aiInterpretabilityScore: scores.AI_INTERPRETABILITY,
      summary: { categories: report.categories, semantic: { available: semantic.available, message: semantic.message } } as Prisma.InputJsonValue,
      issues: { create: issues.map((entry) => ({
        merchantId,
        productId: entry.productId,
        category: entry.category,
        type: entry.type,
        severity: entry.severity,
        description: `${entry.problem}\n\nWhy it matters: ${entry.whyItMatters}`,
        suggestedFix: entry.recommendedFix,
      })) },
    },
  }), { timeout: 15_000, maxWait: 5_000 });

  revalidatePath("/");
  redirect(`/?merchant=${merchantId}`);
}
