type PaymentEvent = { id: string; eventType: string; details: string | null; createdAt: Date; transaction: { id: string; status: string; razorpayPaymentId: string | null } | null };

export function PaymentAuditTrail({ events }: { events: PaymentEvent[] }) {
  return <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold">Payment audit trail</h2><p className="mt-1 text-sm text-slate-600">Traceable approval, Test Mode order, verification, and failure events.</p></div><span className="text-sm text-slate-500">Refresh after checkout to view new events</span></div>
    {events.length === 0 ? <p className="mt-4 text-sm text-slate-500">No payment activity yet.</p> : <ol className="mt-4 space-y-3">{events.map((event) => <li key={event.id} className="rounded-lg border border-slate-200 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold text-slate-900">{event.eventType.replaceAll("_", " ")}</span><time className="text-slate-500">{event.createdAt.toLocaleString()}</time></div>{event.transaction && <p className="mt-1 text-slate-600">Transaction {event.transaction.id} — <span className="font-medium">{event.transaction.status}</span>{event.transaction.razorpayPaymentId ? ` — Payment ${event.transaction.razorpayPaymentId}` : ""}</p>}<p className="mt-1 text-slate-500">{event.details}</p></li>)}</ol>}
  </section>;
}
