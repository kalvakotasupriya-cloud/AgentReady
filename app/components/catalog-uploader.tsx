"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  importCatalog,
} from "@/app/actions/catalog";
import type { ImportCatalogState } from "@/app/actions/catalog";

const initialImportCatalogState: ImportCatalogState = {
  status: "idle",
  message: "",
  errors: [],
};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-400"
    >
      {pending ? "Validating and importing…" : "Validate and import CSV"}
    </button>
  );
}

export function CatalogUploader({ merchantId }: { merchantId: string }) {
  const [state, formAction] = useActionState(importCatalog, initialImportCatalogState);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="merchantId" value={merchantId} />
      <label className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
        <span className="block text-sm font-semibold text-slate-800">CSV catalog</span>
        <span className="mt-1 block text-sm text-slate-500">Required: name, price, currency, stock. Optional: description, category, brand, variantName, variantValue, variantAvailable, variantStock. Products with variants need a variantStock value for each variant.</span>
        <input name="catalog" type="file" accept=".csv,text/csv" className="mt-4 block w-full text-sm text-slate-600 file:mr-4 file:rounded-md file:border-0 file:bg-sky-100 file:px-3 file:py-2 file:font-medium file:text-sky-800 hover:file:bg-sky-200" />
      </label>

      <SubmitButton />

      {state.status === "success" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
          {state.message} Imported {state.importedProducts} product{state.importedProducts === 1 ? "" : "s"} and {state.importedVariants} variant{state.importedVariants === 1 ? "" : "s"}.
        </div>
      )}
      {state.status === "error" && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          <p className="font-semibold">{state.message}</p>
          {state.errors.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {state.errors.map((error, index) => <li key={`${error.row}-${index}`}>{error.message}</li>)}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
