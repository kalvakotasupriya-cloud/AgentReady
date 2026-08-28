export type CatalogVariant = {
  name: string;
  value: string;
  available: boolean;
  stock: number;
};

export type CatalogProduct = {
  name: string;
  description: string | null;
  category: string | null;
  brand: string | null;
  price: string;
  currency: string;
  stock: number;
  variants: CatalogVariant[];
  rowNumbers: number[];
};

export type CatalogValidationError = {
  row: number | null;
  message: string;
};

export type CatalogValidationResult = {
  products: CatalogProduct[];
  errors: CatalogValidationError[];
};

const requiredColumns = ["name", "price", "currency", "stock"];
const supportedColumns = new Set([
  "name",
  "description",
  "category",
  "brand",
  "price",
  "currency",
  "stock",
  "variantname",
  "variantvalue",
  "variantavailable",
  "variantstock",
]);

function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    const nextCharacter = content[index + 1];

    if (character === '"') {
      if (quoted && nextCharacter === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(value.trim());
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }
      row.push(value.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (quoted) {
    throw new Error("The CSV has an unmatched quote. Please check the file and try again.");
  }

  row.push(value.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function requiredValue(value: string | undefined, column: string, row: number) {
  if (!value) {
    return `Row ${row}: ${column} is required.`;
  }

  return null;
}

function nullableValue(value: string | undefined) {
  return value?.trim() || null;
}

function productKey(values: { name: string; category: string | null; brand: string | null }) {
  return [values.name, values.category ?? "", values.brand ?? ""]
    .map((value) => value.trim().toLocaleLowerCase())
    .join("|");
}

export function validateCatalogCsv(content: string): CatalogValidationResult {
  const rows = parseCsv(content.replace(/^\uFEFF/, ""));
  const errors: CatalogValidationError[] = [];

  if (rows.length < 2) {
    return {
      products: [],
      errors: [{ row: null, message: "Add a header row and at least one product row before uploading." }],
    };
  }

  const headers = rows[0].map((header) => header.toLocaleLowerCase().replace(/[^a-z]/g, ""));
  const headerPositions = new Map<string, number>();

  headers.forEach((header, index) => {
    if (!header) return;
    if (headerPositions.has(header)) {
      errors.push({ row: 1, message: `The ${rows[0][index]} column appears more than once.` });
      return;
    }
    headerPositions.set(header, index);
    if (!supportedColumns.has(header)) {
      errors.push({ row: 1, message: `The column "${rows[0][index]}" is not supported.` });
    }
  });

  for (const requiredColumn of requiredColumns) {
    if (!headerPositions.has(requiredColumn)) {
      errors.push({ row: 1, message: `Add the required "${requiredColumn}" column.` });
    }
  }

  if (errors.length > 0) return { products: [], errors };

  const groups = new Map<string, CatalogProduct & { hasProductOnlyRow: boolean }>();

  rows.slice(1).forEach((cells, index) => {
    const row = index + 2;
    const valueFor = (header: string) => cells[headerPositions.get(header) ?? -1]?.trim();
    const name = valueFor("name");
    const price = valueFor("price");
    const currency = valueFor("currency")?.toUpperCase();
    const stock = valueFor("stock");
    const rowErrors = [
      requiredValue(name, "Product name", row),
      requiredValue(price, "Price", row),
      requiredValue(currency, "Currency", row),
      requiredValue(stock, "Stock", row),
    ].filter((error): error is string => Boolean(error));

    if (price && (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) {
      rowErrors.push(`Row ${row}: enter a price greater than zero with up to two decimal places.`);
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      rowErrors.push(`Row ${row}: currency must be a three-letter code, such as INR or USD.`);
    }
    if (stock && (!/^\d+$/.test(stock) || !Number.isSafeInteger(Number(stock)))) {
      rowErrors.push(`Row ${row}: stock must be a whole number of zero or more.`);
    }

    const variantName = nullableValue(valueFor("variantname"));
    const variantValue = nullableValue(valueFor("variantvalue"));
    const variantAvailable = valueFor("variantavailable")?.toLocaleLowerCase();
    const variantStock = valueFor("variantstock");
    if (Boolean(variantName) !== Boolean(variantValue)) {
      rowErrors.push(`Row ${row}: provide both variantName and variantValue, or leave both blank.`);
    }
    if (variantAvailable && !["true", "false", "yes", "no", "1", "0"].includes(variantAvailable)) {
      rowErrors.push(`Row ${row}: variantAvailable must be true or false.`);
    }
    if (variantName && !variantStock) rowErrors.push(`Row ${row}: variantStock is required when a variant is provided.`);
    if (variantStock && (!/^\d+$/.test(variantStock) || !Number.isSafeInteger(Number(variantStock)))) rowErrors.push(`Row ${row}: variantStock must be a whole number of zero or more.`);

    if (rowErrors.length > 0 || !name || !price || !currency || !stock) {
      errors.push(...rowErrors.map((message) => ({ row, message })));
      return;
    }

    const product = {
      name,
      description: nullableValue(valueFor("description")),
      category: nullableValue(valueFor("category")),
      brand: nullableValue(valueFor("brand")),
      price,
      currency,
      stock: Number(stock),
    };
    const key = productKey(product);
    const existing = groups.get(key);

    if (!existing) {
      groups.set(key, {
        ...product,
        variants: variantName && variantValue
          ? [{ name: variantName, value: variantValue, available: !["false", "no", "0"].includes(variantAvailable ?? "true"), stock: Number(variantStock) }]
          : [],
        rowNumbers: [row],
        hasProductOnlyRow: !variantName,
      });
      return;
    }

    const detailsMatch = ["description", "price", "currency", "stock"].every(
      (field) => existing[field as keyof CatalogProduct] === product[field as keyof typeof product],
    );
    if (!detailsMatch) {
      errors.push({ row, message: `Row ${row}: this product appears again with different catalog details. Keep its details consistent.` });
      return;
    }

    existing.rowNumbers.push(row);
    if (!variantName || !variantValue) {
      if (existing.hasProductOnlyRow) {
        errors.push({ row, message: `Row ${row}: this is a duplicate product in the same import.` });
      }
      existing.hasProductOnlyRow = true;
      return;
    }

    if (existing.variants.some((variant) => variant.name.toLocaleLowerCase() === variantName.toLocaleLowerCase() && variant.value.toLocaleLowerCase() === variantValue.toLocaleLowerCase())) {
      errors.push({ row, message: `Row ${row}: this variant is duplicated in the same import.` });
      return;
    }
    existing.variants.push({
      name: variantName,
      value: variantValue,
      available: !["false", "no", "0"].includes(variantAvailable ?? "true"),
      stock: Number(variantStock),
    });
  });

  return { products: [...groups.values()], errors };
}
