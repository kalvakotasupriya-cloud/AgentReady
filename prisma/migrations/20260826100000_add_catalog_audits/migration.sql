-- Preserve each catalog audit run, its deterministic score breakdown, and the
-- issues produced by that run without changing catalog or policy data.
CREATE TYPE "AuditCategory" AS ENUM (
  'PRODUCT_DISCOVERABILITY',
  'TRANSACTION_READINESS',
  'FULFILLMENT_CLARITY',
  'POLICY_CLARITY',
  'AI_INTERPRETABILITY'
);

CREATE TABLE "CatalogAudit" (
  "id" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  "overallScore" INTEGER NOT NULL,
  "productDiscoverabilityScore" INTEGER NOT NULL,
  "transactionReadinessScore" INTEGER NOT NULL,
  "fulfillmentClarityScore" INTEGER NOT NULL,
  "policyClarityScore" INTEGER NOT NULL,
  "aiInterpretabilityScore" INTEGER NOT NULL,
  "summary" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CatalogAudit_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "AuditIssue" ADD COLUMN "catalogAuditId" TEXT;
ALTER TABLE "AuditIssue" ADD COLUMN "category" "AuditCategory";

CREATE INDEX "CatalogAudit_merchantId_createdAt_idx" ON "CatalogAudit"("merchantId", "createdAt");
CREATE INDEX "AuditIssue_catalogAuditId_severity_idx" ON "AuditIssue"("catalogAuditId", "severity");

ALTER TABLE "CatalogAudit" ADD CONSTRAINT "CatalogAudit_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditIssue" ADD CONSTRAINT "AuditIssue_catalogAuditId_fkey"
  FOREIGN KEY ("catalogAuditId") REFERENCES "CatalogAudit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
