import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { RiskBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { money } from "@/lib/money.ts";
import { reminderQueue } from "@/lib/tracker-data.ts";

export const metadata = { title: "Reminders" };

export default async function Reminders() {
  const s = await auth.requireSession();
  const q = await reminderQueue(s.workspaceId);
  return (
    <>
      <PageHead title="Reminders" sub="Drafted payment reminders, highest risk first. You read and send each one yourself." />
      <section className="card" aria-label="Ready to send" style={{ overflow: "hidden", marginBottom: 16 }}>
        <h2 className="card-pad" style={{ fontSize: 16, paddingBottom: 0 }}>Ready to send ({q.ready.length})</h2>
        {q.ready.length === 0 ? <Empty icon="check" title="Nothing to chase today" sub="New reminders appear here on their planned day." /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Invoice</th><th>Reminder</th><th className="num">Owed</th><th>Risk</th><th /></tr></thead>
              <tbody>
                {q.ready.map(({ inv, step, risk }) => (
                  <tr key={inv.id}>
                    <td><Link href={`/app/invoices/${inv.id}`} className="strong-link mono">{inv.label}</Link><div className="faint">{inv.client_name} · due {fmtDate(inv.due_date)}</div></td>
                    <td>{step.label}</td>
                    <td className="num">{money(inv.balance, inv.currency)}</td>
                    <td>{risk && <RiskBadge level={risk.level} />}<div className="faint" style={{ fontSize: 12.5 }}>{risk?.reasons[0]}</div></td>
                    <td style={{ textAlign: "right" }}><Link href={`/app/invoices/${inv.id}#reminder`} className="btn btn-sm btn-primary">Review and send</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card" aria-label="Coming up" style={{ overflow: "hidden" }}>
        <h2 className="card-pad" style={{ fontSize: 16, paddingBottom: 0 }}>Coming up in the next 7 days</h2>
        {q.soon.length === 0 ? <p className="card-pad faint">Nothing planned this week.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Invoice</th><th>Reminder</th><th className="num">Owed</th></tr></thead>
              <tbody>
                {q.soon.map(({ inv, step, date }) => (
                  <tr key={inv.id}><td>{fmtDate(date)}</td><td><Link href={`/app/invoices/${inv.id}`} className="strong-link mono">{inv.label}</Link> <span className="faint">{inv.client_name}</span></td><td>{step.label}</td><td className="num">{money(inv.balance, inv.currency)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
