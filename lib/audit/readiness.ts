export const auditCategories = [
  "PRODUCT_DISCOVERABILITY",
  "TRANSACTION_READINESS",
  "FULFILLMENT_CLARITY",
  "POLICY_CLARITY",
  "AI_INTERPRETABILITY",
] as const;

export type AuditCategory = (typeof auditCategories)[number];
export type AuditSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type AuditIssueType = "TITLE" | "DESCRIPTION" | "CATEGORY" | "BRAND" | "PRICE" | "CURRENCY" | "STOCK" | "VARIANT" | "POLICY" | "DISCOVERABILITY" | "SAFETY" | "OTHER";

export type AuditableProduct = {
  id: string;
  name: string | null;
  description: string | null;
  category: string | null;
  brand: string | null;
  price: number | null;
  currency: string | null;
  stock: number | null;
  variants: { name: string | null; value: string | null; available: boolean | null; stock: number | null }[];
};

export type AuditablePolicy = { type: "RETURN" | "SHIPPING" | "PRIVACY" | "PAYMENT" | "OTHER"; content: string | null };

export type ReadinessIssue = {
  category: AuditCategory;
  type: AuditIssueType;
  severity: AuditSeverity;
  productId?: string;
  problem: string;
  whyItMatters: string;
  recommendedFix: string;
  deduction: number;
};

export type CategoryResult = {
  category: AuditCategory;
  label: string;
  score: number;
  maximumScore: 20;
  passedChecks: string[];
  failedChecks: string[];
  explanation: string;
  recommendedFix: string | null;
};

export type ReadinessReport = {
  overallScore: number;
  categories: CategoryResult[];
  issues: ReadinessIssue[];
};

const labels: Record<AuditCategory, string> = {
  PRODUCT_DISCOVERABILITY: "Product Discoverability",
  TRANSACTION_READINESS: "Transaction Readiness",
  FULFILLMENT_CLARITY: "Fulfillment Clarity",
  POLICY_CLARITY: "Policy Clarity",
  AI_INTERPRETABILITY: "AI Interpretability",
};

const hasText = (value: string | null | undefined, minimum = 1) => Boolean(value?.trim() && value.trim().length >= minimum);

function issue(category: AuditCategory, type: AuditIssueType, severity: AuditSeverity, problem: string, whyItMatters: string, recommendedFix: string, deduction: number, productId?: string): ReadinessIssue {
  return { category, type, severity, problem, whyItMatters, recommendedFix, deduction, productId };
}

function passedChecksFor(category: AuditCategory, issues: ReadinessIssue[]) {
  const types = new Set(issues.filter((entry) => entry.category === category).map((entry) => entry.type));
  const checks: Record<AuditCategory, [AuditIssueType[], string][]> = {
    PRODUCT_DISCOVERABILITY: [[ ["TITLE"], "Meaningful product titles" ], [["DESCRIPTION"], "Useful product descriptions"], [["CATEGORY", "BRAND"], "Explicit category and brand"], [["DISCOVERABILITY"], "Distinct product identity"]],
    TRANSACTION_READINESS: [[["PRICE", "CURRENCY"], "Positive price and ISO currency"], [["STOCK"], "Known non-negative stock"], [["VARIANT"], "Complete, available variants"]],
    FULFILLMENT_CLARITY: [[["POLICY"], "Shipping information"], [["STOCK"], "Understandable product availability"]],
    POLICY_CLARITY: [[["POLICY"], "Return, refund, cancellation, and restriction terms"]],
    AI_INTERPRETABILITY: [[["DISCOVERABILITY"], "Explicit product attributes"], [["VARIANT"], "Understandable variant choices"]],
  };
  return checks[category].filter(([failedTypes]) => failedTypes.every((type) => !types.has(type))).map(([, label]) => label);
}

function categoryResult(category: AuditCategory, issues: ReadinessIssue[]): CategoryResult {
  const categoryIssues = issues.filter((entry) => entry.category === category);
  const score = Math.max(0, 20 - categoryIssues.reduce((total, entry) => total + entry.deduction, 0));
  const failedChecks = [...new Set(categoryIssues.map((entry) => entry.problem))];
  return {
    category,
    label: labels[category],
    score,
    maximumScore: 20,
    passedChecks: passedChecksFor(category, issues),
    failedChecks,
    explanation: failedChecks.length ? `${failedChecks.length} check${failedChecks.length === 1 ? "" : "s"} needs attention before an AI buyer can proceed confidently.` : "All deterministic checks passed for this category.",
    recommendedFix: categoryIssues[0]?.recommendedFix ?? null,
  };
}

export function evaluateCatalog(products: AuditableProduct[], policies: AuditablePolicy[]): ReadinessReport {
  const issues: ReadinessIssue[] = [];
  const normalizedNames = new Map<string, string[]>();
  const returnPolicy = policies.find((policy) => policy.type === "RETURN" && hasText(policy.content));
  const shippingPolicy = policies.find((policy) => policy.type === "SHIPPING" && hasText(policy.content));
  const policyText = policies.map((policy) => policy.content ?? "").join(" ").toLocaleLowerCase();

  for (const product of products) {
    const name = product.name?.trim() ?? "";
    if (!hasText(name, 3)) issues.push(issue("PRODUCT_DISCOVERABILITY", "TITLE", "HIGH", "Product name is missing or not meaningful.", "An AI buyer needs a specific product title to identify and recommend an item.", "Add a clear product name with the product type and distinguishing attributes.", 4, product.id));
    else normalizedNames.set(name.toLocaleLowerCase(), [...(normalizedNames.get(name.toLocaleLowerCase()) ?? []), product.id]);
    if (!hasText(product.description, 20)) issues.push(issue("PRODUCT_DISCOVERABILITY", "DESCRIPTION", "HIGH", "Product description is missing or too brief.", "An AI buyer cannot reliably understand benefits, material, size, or intended use from a sparse description.", "Add a concise description with material, use case, and key product attributes.", 4, product.id));
    if (!hasText(product.category)) issues.push(issue("PRODUCT_DISCOVERABILITY", "CATEGORY", "MEDIUM", "Product category is missing.", "Category data helps an AI buyer find the product for a shopper's intent.", "Assign a specific, shopper-friendly category.", 3, product.id));
    if (!hasText(product.brand)) issues.push(issue("PRODUCT_DISCOVERABILITY", "BRAND", "MEDIUM", "Product brand is missing.", "Brand information helps an AI buyer distinguish otherwise similar products.", "Add the merchant or manufacturer brand.", 3, product.id));

    if (!(typeof product.price === "number" && Number.isFinite(product.price) && product.price > 0)) issues.push(issue("TRANSACTION_READINESS", "PRICE", "CRITICAL", "Product price is missing or invalid.", "An AI buyer cannot prepare a purchase without a positive, explicit price.", "Set a positive numeric price for this product.", 5, product.id));
    if (!(typeof product.currency === "string" && /^[A-Z]{3}$/.test(product.currency))) issues.push(issue("TRANSACTION_READINESS", "CURRENCY", "HIGH", "Product currency is missing or invalid.", "A price without an unambiguous currency can lead to an unsafe purchase decision.", "Set a valid three-letter ISO currency code, such as INR.", 4, product.id));
    if (!(typeof product.stock === "number" && Number.isSafeInteger(product.stock) && product.stock >= 0)) issues.push(issue("TRANSACTION_READINESS", "STOCK", "HIGH", "Product stock is unknown or invalid.", "An AI buyer needs reliable availability before moving toward checkout.", "Provide a non-negative whole-number stock quantity.", 5, product.id));
    for (const variant of product.variants) {
      if (!hasText(variant.name) || !hasText(variant.value)) issues.push(issue("TRANSACTION_READINESS", "VARIANT", "HIGH", "A variant choice is incomplete.", "An AI buyer cannot present a selectable option when its name or value is missing.", "Provide both a variant name and value for every variant.", 3, product.id));
      if (typeof variant.available !== "boolean") issues.push(issue("TRANSACTION_READINESS", "VARIANT", "MEDIUM", "Variant availability is unknown.", "An AI buyer must know whether a selected option can be fulfilled.", "Set availability explicitly for every variant.", 2, product.id));
      if (!(typeof variant.stock === "number" && Number.isSafeInteger(variant.stock) && variant.stock >= 0)) issues.push(issue("TRANSACTION_READINESS", "STOCK", "HIGH", "Variant stock is missing or invalid.", "An AI buyer needs stock for the exact selected variant.", "Set a non-negative stock quantity for every variant.", 3, product.id));
      if (variant.available && variant.stock === 0) issues.push(issue("TRANSACTION_READINESS", "VARIANT", "MEDIUM", "A variant is marked available but has no stock.", "An AI buyer could offer an option that cannot be fulfilled.", "Mark zero-stock variants unavailable or update their quantity.", 2, product.id));
    }
  }

  for (const [name, ids] of normalizedNames) {
    if (ids.length > 1) issues.push(issue("PRODUCT_DISCOVERABILITY", "DISCOVERABILITY", "HIGH", `Multiple products share the name "${name}".`, "An AI buyer may recommend the wrong item when product identity is ambiguous.", "Differentiate product names with model, size, material, or another unique attribute.", 4));
  }

  if (!shippingPolicy) issues.push(issue("FULFILLMENT_CLARITY", "POLICY", "HIGH", "Shipping or delivery information is missing.", "An AI buyer should not have to guess whether, where, or when an item can be delivered.", "Add a merchant shipping policy with service area, delivery timing, and charges where applicable.", 12));
  if (products.length === 0 || products.every((product) => !(typeof product.stock === "number" && product.stock > 0) && !product.variants.some((variant) => variant.available && typeof variant.stock === "number" && variant.stock > 0))) issues.push(issue("FULFILLMENT_CLARITY", "STOCK", "HIGH", "No product has clearly fulfillable stock.", "An AI buyer cannot safely prepare a purchase when no item is known to be available.", "Keep stock current and make at least one purchasable product available.", 8));

  if (!returnPolicy) issues.push(issue("POLICY_CLARITY", "POLICY", "HIGH", "Return policy is missing.", "An AI buyer cannot determine whether purchasing is reversible if the customer changes their mind.", "Add a merchant return window and applicable return conditions.", 10));
  if (!/refund|cancel/.test(policyText)) issues.push(issue("POLICY_CLARITY", "POLICY", "HIGH", "Refund or cancellation terms are missing.", "An AI buyer needs to understand what happens when an order must be cancelled or refunded.", "Document refund eligibility, cancellation timing, and how customers receive a refund.", 6));
  if (returnPolicy && !/condition|unused|original|exception|eligible|exclusion/.test(returnPolicy.content ?? "")) issues.push(issue("POLICY_CLARITY", "POLICY", "MEDIUM", "Return restrictions are unclear.", "An AI buyer cannot accurately explain which purchases are eligible for return.", "State return conditions, exclusions, and any non-returnable products.", 4));

  for (const product of products) {
    if (!hasText(product.description, 20) || !hasText(product.category) || !hasText(product.brand)) issues.push(issue("AI_INTERPRETABILITY", "DISCOVERABILITY", "MEDIUM", "Important product attributes are not explicit.", "AI recommendations are less reliable when product identity and attributes must be inferred.", "Add a descriptive summary, category, and brand for this product.", 4, product.id));
    if (product.variants.some((variant) => !hasText(variant.name) || !hasText(variant.value) || typeof variant.available !== "boolean" || typeof variant.stock !== "number")) issues.push(issue("AI_INTERPRETABILITY", "VARIANT", "HIGH", "Variant choices are ambiguous.", "An AI buyer cannot confidently recommend or prepare a specific option.", "Use named, complete variants with explicit availability and stock.", 4, product.id));
  }
  for (const [name, ids] of normalizedNames) if (ids.length > 1) issues.push(issue("AI_INTERPRETABILITY", "DISCOVERABILITY", "HIGH", `Product identity is ambiguous for "${name}".`, "Similar names make it difficult for an AI buyer to select a single confident recommendation.", "Make each product name and its key attributes distinct.", 6));

  const categories = [
    categoryResult("PRODUCT_DISCOVERABILITY", issues),
    categoryResult("TRANSACTION_READINESS", issues),
    categoryResult("FULFILLMENT_CLARITY", issues),
    categoryResult("POLICY_CLARITY", issues),
    categoryResult("AI_INTERPRETABILITY", issues),
  ];
  return { overallScore: categories.reduce((total, category) => total + category.score, 0), categories, issues };
}
