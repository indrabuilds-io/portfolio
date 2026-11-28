import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { BillReader } from "@/components/g12c.tsx";
import { expenseHistory } from "@/lib/documents-data.ts";
import { fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { CATEGORIES, getSettings, listExpenses } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";
import { deleteExpenseAction } from "../../actions.ts";

export const metadata = { title: "Expenses" };

export default async function Expenses() {
  const s = await auth.requireSession();
  const [list, settings, history] = await Promise.all([listExpenses(s.workspaceId), getSettings(s.workspaceId), expenseHistory(s.workspaceId)]);
  const m = (c: number) => money(c, settings.currency);
  const year = new Date().toISOString().slice(0, 4);
  const thisYear = list.filter((e) => e.spent_on.startsWith(year));
  const byCat = CATEGORIES.map((c) => [c, thisYear.filter((e) => e.category === c).reduce((a, e) => a + e.amount_cents, 0)] as const).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = byCat.reduce((a, [, v]) => a + v, 0) || 1;
  return (
    <>
      <PageHead title="Expenses" sub={`${m(thisYear.reduce((a, e) => a + e.amount_cents, 0))} spent in ${year}`} />
      <div className="grid split">
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Paid to</th><th className="hide-sm">Category</th><th style={{ textAlign: "right" }}>Amount</th><th /></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(e.spent_on)}</td>
                    <td><strong>{e.vendor}</strong>{e.note && <div className="faint">{e.note}</div>}</td>
                    <td className="hide-sm"><span className="badge">{e.category}</span></td>
                    <td className="num" style={{ textAlign: "right" }}>{m(e.amount_cents)}</td>
                    <td style={{ textAlign: "right" }}>
                      <form action={deleteExpenseAction}><input type="hidden" name="id" value={e.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${e.vendor} expense`}><Icon name="trash" size={13} /></button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Add an expense</h2>
            <BillReader categories={CATEGORIES} history={history} />
          </section>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>By category, {year}</h2>
            {byCat.map(([c, v]) => (
              <div key={c} className="stack" style={{ gap: 4 }}>
                <div className="row between" style={{ fontSize: 14 }}><span>{c}</span><strong className="num">{m(v)}</strong></div>
                <div className="progress"><span style={{ width: `${(v / total) * 100}%` }} /></div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
