import { CatalogUploader } from "@/app/components/catalog-uploader";
import { AgentReadiness } from "@/app/components/agent-readiness";
import { MerchantPolicies } from "@/app/components/merchant-policies";
import { PaymentAuditTrail } from "@/app/components/payment-audit-trail";
import { runCatalogAudit } from "@/app/actions/audit";
import { createDemoMerchant } from "@/app/actions/catalog";
import { getPrisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type HomeProps = {
  searchParams: Promise<{ merchant?: string; merchantError?: string; auditError?: string }>;
};

async function getDashboardData(merchantId?: string) {
  const prisma = getPrisma();
  const merchants = await prisma.merchant.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
  });
  const selectedMerchant = merchants.find((merchant) => merchant.id === merchantId) ?? merchants[0] ?? null;
  const products = selectedMerchant
    ? await prisma.product.findMany({
        where: { merchantId: selectedMerchant.id },
        include: { variants: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const latestAudit = selectedMerchant
    ? await prisma.catalogAudit.findFirst({
        where: { merchantId: selectedMerchant.id },
        include: { issues: { orderBy: [{ severity: "desc" }, { createdAt: "desc" }] } },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const policies = selectedMerchant
    ? await prisma.merchantPolicy.findMany({ where: { merchantId: selectedMerchant.id }, orderBy: { updatedAt: "desc" } })
    : [];
  const recentPaymentEvents = selectedMerchant
    ? await prisma.auditEvent.findMany({
        where: { merchantId: selectedMerchant.id, eventType: { in: ["PURCHASE_REVIEW_CREATED", "CUSTOMER_APPROVED_PURCHASE", "RAZORPAY_ORDER_CREATED", "RAZORPAY_ORDER_FAILED", "PAYMENT_VERIFIED", "PAYMENT_CANCELLED", "RAZORPAY_SIGNATURE_FAILED"] } },
        include: { transaction: { select: { id: true, status: true, razorpayPaymentId: true } } },
        orderBy: { createdAt: "desc" },
        take: 12,
      })
    : [];

  return { merchants, selectedMerchant, products, latestAudit, policies, recentPaymentEvents };
}

export default async function Home({ searchParams }: HomeProps) {
  const { merchant: merchantId, merchantError, auditError } = await searchParams;
  let dashboard: Awaited<ReturnType<typeof getDashboardData>> | null = null;
  let databaseError: string | null = null;

  try {
    dashboard = await getDashboardData(merchantId);
  } catch (error) {
    databaseError = error instanceof Error ? error.message : "We could not connect to the database.";
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-10 text-slate-900 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col gap-3 border-b border-slate-200 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-sm font-semibold uppercase tracking-[0.18em] text-sky-700">AgentReady</p>
            <h1 className="text-3xl font-bold tracking-tight">Merchant catalog</h1>
            <p className="mt-2 max-w-2xl text-slate-600">Upload a product CSV, validate it safely on the server, and prepare normalized catalog data for agent-readiness work.</p>
          </div>
          <a className="text-sm font-medium text-sky-700 underline underline-offset-4" href="/sample-catalog.csv" download>Download sample CSV</a>
        </header>

        {databaseError ? (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="font-semibold text-amber-950">Connect PostgreSQL to start importing</h2>
            <p className="mt-2 text-sm text-amber-900">{databaseError}</p>
            <p className="mt-3 text-sm text-amber-900">Copy <code className="rounded bg-amber-100 px-1">.env.example</code> to <code className="rounded bg-amber-100 px-1">.env</code>, add your local PostgreSQL URL, then run <code className="rounded bg-amber-100 px-1">npx prisma migrate dev --name init</code>.</p>
          </section>
        ) : (
          <>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-semibold">1. Choose a merchant</h2>
                {merchantError && <p className="mt-3 rounded-md bg-rose-50 p-3 text-sm text-rose-800">{merchantError}</p>}
                {dashboard?.merchants.length ? (
                  <form method="GET" className="mt-4">
                    <label htmlFor="merchant" className="block text-sm font-medium text-slate-700">Active merchant</label>
                    <select id="merchant" name="merchant" defaultValue={dashboard.selectedMerchant?.id} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      {dashboard.merchants.map((merchant) => <option key={merchant.id} value={merchant.id}>{merchant.name}</option>)}
                    </select>
                    <button className="mt-3 text-sm font-semibold text-sky-700 hover:text-sky-900">Switch merchant</button>
                  </form>
                ) : <p className="mt-3 text-sm text-slate-600">Create a demo merchant to begin.</p>}

                <form action={createDemoMerchant} className="mt-5 border-t border-slate-100 pt-5">
                  <label htmlFor="name" className="block text-sm font-medium text-slate-700">New demo merchant</label>
                  <div className="mt-2 flex gap-2">
                    <input id="name" name="name" maxLength={255} placeholder="e.g. Nimbus Goods" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <button className="shrink-0 rounded-lg border border-sky-700 px-3 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50">Create</button>
                  </div>
                </form>
              </section>

              {dashboard?.selectedMerchant && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-semibold">2. Upload catalog</h2>
                  <p className="mt-1 text-sm text-slate-600">Validation happens on the server before anything is saved.</p>
                  <div className="mt-4"><CatalogUploader merchantId={dashboard.selectedMerchant.id} /></div>
                </section>
              )}
            </div>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
                <div>
                  <h2 className="text-lg font-semibold">Imported products</h2>
                  <p className="mt-1 text-sm text-slate-600">{dashboard?.selectedMerchant ? `Catalog for ${dashboard.selectedMerchant.name}` : "Select a merchant to view its catalog."}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-600">{dashboard?.products.length ?? 0} products</span>
              </div>
              {dashboard?.products.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Product</th><th className="px-5 py-3 font-semibold">Category</th><th className="px-5 py-3 font-semibold">Price</th><th className="px-5 py-3 font-semibold">Stock</th><th className="px-5 py-3 font-semibold">Variants</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.products.map((product) => {
                        const hasVariants = product.variants.length > 0;
                        const totalVariantStock = product.variants.reduce((total, variant) => total + variant.stock, 0);

                        return <tr key={product.id} className="align-top"><td className="px-5 py-4"><p className="font-semibold text-slate-900">{product.name}</p><p className="mt-1 max-w-xs text-slate-500">{product.brand ?? "No brand"}</p></td><td className="px-5 py-4 text-slate-600">{product.category ?? "—"}</td><td className="px-5 py-4 font-medium">{product.currency} {product.price.toFixed(2)}</td><td className="px-5 py-4 text-slate-600">{hasVariants ? `${totalVariantStock} total` : product.stock}</td><td className="px-5 py-4 text-slate-600">{hasVariants ? <ul className="space-y-1">{product.variants.map((variant) => <li key={variant.id}>{variant.name} {variant.value} — {variant.available && variant.stock > 0 ? `${variant.stock} available` : "Out of stock"}</li>)}</ul> : "—"}</td></tr>;
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <div className="px-6 py-16 text-center text-sm text-slate-500">No products yet. Create a merchant and upload a validated CSV to see the catalog here.</div>}
            </section>
          </div>
          {dashboard?.selectedMerchant && <div>
            <div className="mt-6"><MerchantPolicies merchantId={dashboard.selectedMerchant.id} merchantName={dashboard.selectedMerchant.name} savedPolicies={dashboard.policies} /></div>
            {auditError && <p className="mt-6 rounded-md bg-rose-50 p-3 text-sm text-rose-800">{auditError}</p>}
            <form action={runCatalogAudit} className="mt-6 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">4. Run the audit after changing catalog data or policies.</p><div><input type="hidden" name="merchantId" value={dashboard.selectedMerchant.id} /><button className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">Run readiness audit</button></div></form>
            <AgentReadiness audit={dashboard.latestAudit} merchantId={dashboard.selectedMerchant.id} />
            <PaymentAuditTrail events={dashboard.recentPaymentEvents} />
          </div>}
          </>
        )}
      </div>
    </main>
  );
}
