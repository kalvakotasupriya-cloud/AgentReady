-- Variant quantities are authoritative for products with variants. Existing
-- catalogs should be re-imported with explicit variantStock values.
ALTER TABLE "ProductVariant" ADD COLUMN "stock" INTEGER NOT NULL DEFAULT 0;

-- Legacy boolean-only variants cannot safely be assigned a quantity.
UPDATE "ProductVariant" SET "available" = false WHERE "stock" = 0;
