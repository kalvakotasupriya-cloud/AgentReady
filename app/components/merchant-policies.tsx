import type { MerchantPolicy } from "@/generated/prisma/client";
import { saveMerchantPolicy } from "@/app/actions/policies";

const policies = [
  { type: "SHIPPING", title: "Shipping & delivery", hint: "Service area, delivery timeline, and any shipping charges." },
  { type: "RETURN", title: "Return policy", hint: "Return window, eligibility, conditions, and exclusions." },
  { type: "PAYMENT", title: "Refund & cancellation", hint: "Cancellation timing, refund eligibility, and refund method." },
] as const;

export function MerchantPolicies({ merchantId, merchantName, savedPolicies }: { merchantId: string; merchantName: string; savedPolicies: MerchantPolicy[] }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h2 className="text-lg font-semibold">3. Merchant policies</h2><p className="mt-1 text-sm text-slate-600">Policies for {merchantName}. Save them, then rerun the readiness audit to update fulfillment and policy scores.</p></div>
      <span className="rounded-full bg-sky-50 px-3 py-1 text-sm font-medium text-sky-800">{savedPolicies.filter((policy) => policies.some((item) => item.type === policy.type && policy.content.trim())).length} of 3 saved</span>
    </div>
    <div className="mt-5 grid gap-4 lg:grid-cols-3">
      {policies.map((policy) => {
        const current = savedPolicies.find((entry) => entry.type === policy.type);
        return <form key={policy.type} action={saveMerchantPolicy} className="rounded-lg border border-slate-200 p-4">
          <input type="hidden" name="merchantId" value={merchantId} />
          <input type="hidden" name="type" value={policy.type} />
          <label className="block font-semibold text-slate-900" htmlFor={`policy-${policy.type}`}>{policy.title}</label>
          <p className="mt-1 min-h-10 text-xs text-slate-500">{policy.hint}</p>
          <textarea id={`policy-${policy.type}`} name="content" defaultValue={current?.content ?? ""} required minLength={10} maxLength={10000} rows={6} placeholder="Add clear customer-facing terms…" className="mt-3 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button className="mt-3 rounded-md border border-sky-700 px-3 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50">Save policy</button>
        </form>;
      })}
    </div>
  </section>;
}
