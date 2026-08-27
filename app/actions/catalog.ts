"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { validateCatalogCsv, type CatalogValidationError } from "@/lib/catalog/csv";
import { getPrisma } from "@/lib/prisma";

export type ImportCatalogState = {
  status: "idle" | "success" | "error";
  message: string;
  errors: CatalogValidationError[];
  importedProducts?: number;
  importedVariants?: number;
};

// Catalog imports can contain many nested product and variant writes. Keep the
// transaction bounded, while allowing enough time for a normal Neon round trip.
const catalogImportTransactionOptions = {
  maxWait: 10_000,
  timeout: 30_000,
} as const;

export async function createDemoMerchant(formData: FormData) {
  const requestedName = String(formData.get("name") ?? "").trim();
  const name = requestedName || "AgentReady Demo Store";

  if (name.length > 255) {
    redirect("/?merchantError=Merchant%20name%20must%20be%20255%20characters%20or%20fewer.");
  }

  const merchant = await getPrisma().merchant.create({ data: { name } });
  redirect(`/?merchant=${merchant.id}`);
}

export async function importCatalog(
  _previousState: ImportCatalogState,
  formData: FormData,
): Promise<ImportCatalogState> {
  const merchantId = String(formData.get("merchantId") ?? "");
  const file = formData.get("catalog");

  if (!merchantId) {
    return { status: "error", message: "Select a merchant before uploading a catalog.", errors: [] };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choose a CSV file to upload.", errors: [] };
  }
  if (!file.name.toLocaleLowerCase().endsWith(".csv")) {
    return { status: "error", message: "Only CSV files are supported at the moment.", errors: [] };
  }
  if (file.size > 2 * 1024 * 1024) {
    return { status: "error", message: "This CSV is larger than 2 MB. Split it into smaller files and try again.", errors: [] };
  }

  let validation;
  try {
    validation = validateCatalogCsv(await file.text());
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "We could not read that CSV file.",
      errors: [],
    };
  }

  if (validation.errors.length > 0) {
    return {
      status: "error",
      message: "Please fix the highlighted CSV issues and upload the file again.",
      errors: validation.errors.slice(0, 50),
    };
  }

  try {
    const prisma = getPrisma();
    const merchant = await prisma.merchant.findUnique({ where: { id: merchantId }, select: { id: true } });
    if (!merchant) {
      return { status: "error", message: "That merchant is no longer available. Refresh and try again.", errors: [] };
    }

    await prisma.$transaction(
      validation.products.map((product) =>
        prisma.product.create({
          data: {
            merchantId,
            name: product.name,
            description: product.description,
            category: product.category,
            brand: product.brand,
            price: product.price,
            currency: product.currency,
            stock: product.stock,
            variants: {
              create: product.variants,
            },
          },
        }),
      ),
      catalogImportTransactionOptions,
    );

    revalidatePath("/");
    return {
      status: "success",
      message: "Your catalog was imported successfully.",
      errors: [],
      importedProducts: validation.products.length,
      importedVariants: validation.products.reduce((total, product) => total + product.variants.length, 0),
    };
  } catch (error) {
    console.error("Catalog import failed", error);
    return {
      status: "error",
      message: "We could not import this catalog. Please check your database connection and try again.",
      errors: [],
    };
  }
}
