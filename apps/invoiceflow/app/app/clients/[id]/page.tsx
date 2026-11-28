import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { RiskBadge, StatusBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings } from "@/lib/invoices.ts";
import { money, sumByCurrency } from "@/lib/money.ts";
import { clientHistory } from "@/lib/tracker-data.ts";
import { newInvoiceAction } from "../../../actions.ts";
import { ReceiptForm } from "@/components/g12.tsx";

export const metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const [h, settings] = await Promise.all([clientHistory(s.workspaceId, (await params).id), getSettings(s.workspaceId)]);
  if (!h) notFound();
  const st = h.stats;
  // Open invoices that one payment can cover, per currency (G12a).
  const byCurrency: Record<string, { id: string; label: string; due_date: string; number: number; balance: number }[]> = {};
  for (const i of h.invoices) if (i.base === "sent" && i.balance > 0) (byCurrency[i.currency] ??= []).push({ id: i.id, label: i.label, due_date: i.due_date, number: i.number, balance: i.balance });
  const todayIso = new Date().toISOString().slice(0, 10);
  // Totals per currency, never converted (G12a).
  const billed = h.invoices.filter((i) => i.status !== "draft" && i.status !== "void");
  const sum = (f: (i: (typeof billed)[number]) => number) => sumByCurrency(billed.map((i) => ({ currency: i.currency, amount: f(i) })), h.client.currency ?? settings.currency).text;
  const timing = (d: number | null) => (d === null ? "—" : d > 0 ? `${d} day${d === 1 ? "" : "s"} late` : d < 0 ? `${-d} day${d === -1 ? "" : "s"} early` : "On the day");
  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href="/app/clients" className="btn btn-ghost btn-icon" aria-label="All clients"><Icon name="arrowLeft" /></Link>
          <div><p className="faint">{h.client.email || "No email"}</p><h1 className="page-title" style={{ fontSize: 26 }}>{h.client.name}</h1></div>
        </div>
        <form action={newInvoiceAction}><input type="hidden" name="clientId" value={h.client.id} /><SubmitButton className="btn btn-primary"><Icon name="plus" /> New invoice</SubmitButton></form>
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }} aria-label="Payment summary" role="group">
        <div className="card stat"><div className="stat-label">Invoiced</div><div className="stat-value">{sum((i) => i.totals.total)}</div></div>
        <div className="card stat tone-ok"><div className="stat-label">Paid</div><div className="stat-value">{sum((i) => i.totals.total - i.balance)}</div></div>
        <div className="card stat"><div className="stat-label">Owed</div><div className="stat-value">{sum((i) => i.balance)}</div></div>
        <div className="card stat"><div className="stat-label">Pays in</div><div className="stat-value">{st.avgDaysToPay === null ? "—" : `${st.avgDaysToPay} days`}</div>
          <p className="faint">{st.onTimePct === null ? "No paid invoices yet" : `${st.onTimePct}% on time · ${timing(st.avgDaysLate)} on average`}</p></div>
      </div>
      <div className="grid split">
        <section className="card" aria-label="Invoices" style={{ overflow: "hidden" }}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Invoice</th><th>Due</th><th className="num">Total</th><th>Paid</th><th>Status</th></tr></thead>
              <tbody>
                {h.invoices.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/app/invoices/${i.id}`} className="strong-link mono">{i.label}</Link><div className="faint">{fmtDate(i.issue_date)}</div></td>
                    <td>{fmtDate(i.due_date)}</td>
                    <td className="num">{money(i.totals.total, i.currency)}</td>
                    <td>{i.paidOn ? <>{fmtDate(i.paidOn)}<div className={i.daysLate! > 0 ? "late-text" : "faint"}>{timing(i.daysLate)}</div></> : i.paid ? <span className="faint">{money(i.paid, i.currency)} so far</span> : "—"}</td>
                    <td><StatusBadge status={i.status} />{i.risk && i.risk.level !== "low" && <div style={{ marginTop: 4 }}><RiskBadge level={i.risk.level} /></div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="stack">
          <section className="card card-pad stack" aria-label="One payment, several invoices" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 16 }}>Record one payment for several invoices</h2>
            <ReceiptForm clientId={h.client.id} byCurrency={byCurrency} today={todayIso} />
          </section>
          <section className="card card-pad stack" aria-label="Payments" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 16 }}>Payments received</h2>
            {h.payments.length === 0 && <p className="faint">None yet.</p>}
            {h.payments.map((p) => (
              <div key={p.id} className="row between" style={{ fontSize: 14 }}>
                <span>{fmtDate(p.paid_on)} · <Link href={`/app/invoices/${p.invoiceId}`} className="mono">{p.label}</Link> <span className="faint">{p.method}</span></span>
                <strong className="num">{money(p.amount_cents, p.currency)}</strong>
              </div>
            ))}
          </section>
          <section className="card card-pad stack" aria-label="Recent activity" style={{ gap: 6 }}>
            <h2 style={{ fontSize: 16 }}>Recent activity</h2>
            {h.activity.length === 0 && <p className="faint">Nothing recorded yet.</p>}
            {h.activity.map((a) => <div key={a.id} style={{ fontSize: 13.5 }}>{a.text}<span className="faint"> · {fmtDate(new Date(a.created_at).toISOString().slice(0, 10))}</span></div>)}
          </section>
        </aside>
      </div>
    </>
  );
}
