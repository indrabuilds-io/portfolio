import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { reportData } from "@/lib/g12b.ts";
import { invoiceSummary, outstandingSummary, validRange } from "@/lib/g12b-rules.ts";
import { today } from "@/lib/invoices.ts";
import { money, sumByCurrency } from "@/lib/money.ts";

export const metadata = { title: "Reports" };

/** G12b: invoice summary for a date range, what is owed at its end, payments and expenses in it; each downloads as CSV. */
export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const t = today();
  const { from, to, note } = validRange(sp.from, sp.to, t);
  const d = await reportData(s.workspaceId, from, to);
  const inv = invoiceSummary(d.invoices, from, to);
  const out = outstandingSummary(d.invoices, to > t ? t : to);
  const received = sumByCurrency(d.payments.map((p) => ({ currency: p.currency, amount: p.amount })), d.currency).text;
  const spent = d.expenses.reduce((a, e) => a + e.amount_cents, 0);
  const q = `from=${from}&to=${to}`;
  const dl = (kind: string, label: string) => (
    <a className="btn btn-sm" href={`/api/report?kind=${kind}&${q}`} download><Icon name="download" size={13} /> {label}</a>
  );
  return (
    <>
      <PageHead title="Reports" sub="Pick a date range. Amounts are added per currency and never converted." />
      <form className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 6 }} action="/app/reports" aria-label="Date range">
        <label className="row" style={{ gap: 6 }}><span className="faint">From</span><input className="input" type="date" name="from" defaultValue={from} aria-label="From" /></label>
        <label className="row" style={{ gap: 6 }}><span className="faint">To</span><input className="input" type="date" name="to" defaultValue={to} aria-label="To" /></label>
        <button className="btn">Show</button>
      </form>
      {note && <p className="faint" role="status">{note}</p>}

      <div className="grid cols-3" style={{ margin: "12px 0 16px" }}>
        <div className="card stat"><div className="stat-label">Invoices issued</div><div className="stat-value">{inv.count}</div>
          <p className="faint">{inv.byCurrency.map((c) => money(c.total, c.currency)).join(" + ") || "—"}</p></div>
        <div className="card stat tone-ok"><div className="stat-label">Received</div><div className="stat-value" style={{ fontSize: 22 }}>{received}</div>
          <p className="faint">{d.payments.length} payment{d.payments.length === 1 ? "" : "s"}</p></div>
        <div className="card stat"><div className="stat-label">Expenses</div><div className="stat-value" style={{ fontSize: 22 }}>{money(spent, d.currency)}</div>
          <p className="faint">{d.expenses.length} recorded</p></div>
      </div>

      <div className="grid split">
        <section className="card card-pad stack" aria-label="Invoice summary">
          <div className="row between"><h2 style={{ fontSize: 16 }}>Invoice summary</h2>{dl("invoices", "CSV")}</div>
          {inv.count === 0 ? <p className="faint">No invoices issued in this range.</p> : (
            <table className="table">
              <thead><tr><th>Currency</th><th className="num">Invoices</th><th className="num">Billed</th><th className="num">Still owed</th></tr></thead>
              <tbody>{inv.byCurrency.map((c) => <tr key={c.currency}><td>{c.currency}</td><td className="num">{c.count}</td><td className="num">{money(c.total, c.currency)}</td><td className="num">{money(c.open, c.currency)}</td></tr>)}</tbody>
            </table>
          )}
          {inv.byStatus.length > 0 && <p className="faint" style={{ margin: 0 }}>By status: {inv.byStatus.map(([k, n]) => `${n} ${k}`).join(" · ")}</p>}
          <div className="row" style={{ gap: 6 }}>{dl("payments", "Payments CSV")}{dl("expenses", "Expenses CSV")}</div>
        </section>
        <section className="card card-pad stack" aria-label="Outstanding summary">
          <div className="row between"><h2 style={{ fontSize: 16 }}>Owed on {to > t ? t : to}</h2>{dl("outstanding", "CSV")}</div>
          {out.count === 0 ? <p className="faint">Nothing owed.</p> : out.byCurrency.map((c) => (
            <div key={c.currency} className="stack" style={{ gap: 6 }}>
              <div className="row between"><strong>{c.currency}</strong><strong>{money(c.total, c.currency)}</strong></div>
              {c.aging.map((a) => <div key={a.label} className="row between" style={{ fontSize: 14 }}><span className="muted">{a.label}</span><span className="num">{money(a.amount, c.currency)}</span></div>)}
              <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Largest: {c.clients.slice(0, 3).map(([n, a]) => `${n} ${money(a, c.currency)}`).join(" · ")}</p>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
