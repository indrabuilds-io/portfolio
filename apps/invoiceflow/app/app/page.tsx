import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { StatusBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { dashboard, getSettings } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";
import { newInvoiceAction } from "../actions.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { overview } from "@/lib/overview.ts";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const s = await auth.requireSession();
  const [d, settings] = await Promise.all([dashboard(s.workspaceId), getSettings(s.workspaceId)]);
  const m = (c: number) => money(c, settings.currency);
  const o = await overview(s.workspaceId, settings.currency);
  const max = Math.max(1, ...d.income, ...d.spent);
  const agingMax = Math.max(1, ...d.aging.map((a) => a.amount));
  const monthLabel = (ym: string) => new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Overview" sub={`${settings.business_name} · ${d.drafts} draft${d.drafts === 1 ? "" : "s"} waiting`}>
        <form action={newInvoiceAction}><SubmitButton className="btn btn-primary"><Icon name="plus" /> New invoice</SubmitButton></form>
      </PageHead>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">Outstanding</div><div className="stat-value">{m(d.outstanding)}</div><p className="faint">still to be paid{d.otherOutstanding.length > 0 && <> · also {d.otherOutstanding.map(([c, a]) => money(a, c)).join(" + ")}</>}</p></div>
        <div className="card stat tone-bad"><div className="stat-label">Overdue</div><div className="stat-value">{m(d.overdueAmount)}</div><p className="faint">{d.overdueCount} invoice{d.overdueCount === 1 ? "" : "s"}</p></div>
        <div className="card stat tone-ok"><div className="stat-label">Paid (30 days)</div><div className="stat-value">{m(d.paid30)}</div></div>
        <div className="card stat"><div className="stat-label">Spent (30 days)</div><div className="stat-value">{m(d.spent30)}</div><p className="faint">profit {m(d.paid30 - d.spent30)}</p></div>
      </div>
      <div className="grid split">
        <section className="card card-pad stack">
          <div className="row between">
            <h2 style={{ fontSize: 16 }}>Money in and out, last 6 months</h2>
            <div className="legend"><span><i style={{ background: "var(--accent)" }} />Paid to you</span><span><i style={{ background: "var(--text-3)" }} />Expenses</span></div>
          </div>
          <div className="bars" role="img" aria-label={`Income per month: ${d.income.map((x) => m(x)).join(", ")}`}>
            {d.months.map((mo, i) => (
              <div key={mo} className="bar-group" title={`${monthLabel(mo)}: ${m(d.income[i]!)} in, ${m(d.spent[i]!)} out`}>
                <div className="bar-pair">
                  <span className="in" style={{ height: `${(d.income[i]! / max) * 100}%` }} />
                  <span className="out" style={{ height: `${(d.spent[i]! / max) * 100}%` }} />
                </div>
                <span className="faint">{monthLabel(mo)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card card-pad stack">
          <h2 style={{ fontSize: 16 }}>Who owes what, by age</h2>
          {d.aging.map((a, i) => (
            <div key={a.label} className="stack" style={{ gap: 4 }}>
              <div className="row between"><span className={i ? "muted" : ""}>{a.label}</span><strong>{m(a.amount)}</strong></div>
              <div className="progress"><span style={{ width: `${(a.amount / agingMax) * 100}%`, background: i === 0 ? "var(--accent)" : i === 1 ? "var(--warn)" : "var(--bad)" }} /></div>
            </div>
          ))}
          {d.topClients.length > 0 && (
            <>
              <h3 style={{ fontSize: 14, marginTop: 8 }}>Top clients (paid)</h3>
              {d.topClients.map(([name, amount]) => <div key={name} className="row between" style={{ fontSize: 14 }}><span>{name}</span><span className="num">{m(amount)}</span></div>)}
            </>
          )}
        </section>
      </div>
      <div className="grid cols-3 iv-cards">
        <section className="card" aria-labelledby="iv-pay-h">
          <h2 id="iv-pay-h" className="iv-h">Latest payments</h2>
          {o.payments.length === 0 ? <p className="iv-empty faint">No payments yet.</p> : (
            <ul className="iv-list">{o.payments.map((p) => (
              <li key={p.id}><span className="iv-main"><strong>{money(p.amount, p.currency)}</strong><span className="faint">{p.client} · {fmtDate(p.on)}</span></span></li>
            ))}</ul>
          )}
        </section>
        <section className="card" aria-labelledby="iv-rem-h">
          <h2 id="iv-rem-h" className="iv-h">Follow-ups ready {o.ready > 0 && <span className="nav-count">{o.ready}</span>}</h2>
          {o.ready === 0 ? <p className="iv-empty"><Icon name="check" size={15} /> Nobody to chase today.</p> : (
            <>
              <ul className="iv-list">{o.readyTop.map((r) => (
                <li key={r.label}><span className="iv-main"><strong>{r.step}</strong><span className="faint">{r.label} · {r.client ?? "No client"}</span></span></li>
              ))}</ul>
              <Link href="/app/reminders" className="iv-more">Open the queue <Icon name="arrowRight" size={13} /></Link>
            </>
          )}
        </section>
        <section className="card" aria-labelledby="iv-next-h">
          <h2 id="iv-next-h" className="iv-h">Next automatic drafts</h2>
          {o.next.length === 0 ? <p className="iv-empty faint">No repeating invoices.</p> : (
            <ul className="iv-list">{o.next.map((x) => (
              <li key={x.id}><span className="iv-main"><strong>{fmtDate(x.on)}</strong><span className="faint">Every {x.every === 1 ? "month" : `${x.every} months`}</span></span></li>
            ))}</ul>
          )}
        </section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: 16, padding: "16px 18px 6px" }}>Chase these</h2>
        {d.attention.length === 0 ? (
          <p className="faint" style={{ padding: "0 18px 18px" }}>Nothing overdue. Nice.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {d.attention.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/app/invoices/${i.id}`} className="strong-link mono">{i.label}</Link></td>
                    <td>{i.client_name}</td>
                    <td className="muted">due {fmtDate(i.due_date)}</td>
                    <td className="num"><strong>{money(i.balance, i.currency)}</strong></td>
                    <td><StatusBadge status={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
