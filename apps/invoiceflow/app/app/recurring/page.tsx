import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings, labelFor, listInvoices } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";
import { EVERY_LABEL } from "@/lib/documents.ts";
import { listSchedules } from "@/lib/documents-data.ts";
import { scheduleControlAction } from "../../actions.ts";

export const metadata = { title: "Recurring" };

export default async function Recurring() {
  const s = await auth.requireSession();
  const [list, invoices, settings] = await Promise.all([listSchedules(s.workspaceId), listInvoices(s.workspaceId), getSettings(s.workspaceId)]);
  return (
    <>
      <PageHead title="Recurring invoices" sub="On each date a draft copy is made. Nothing is sent until you check it and press send." />
      <div className="card">
        {list.length === 0 ? <Empty icon="clock" title="No recurring invoices" sub="Open any invoice and choose “Make recurring”." /> : (
          <div className="table-wrap">
            <table className="table" aria-label="Recurring invoices">
              <thead><tr><th>Copy of</th><th>Repeats</th><th>Next draft</th><th className="num">Amount</th><th className="hide-sm">Made so far</th><th /></tr></thead>
              <tbody>
                {list.map((r) => {
                  const tpl = invoices.find((i) => i.id === r.template_id);
                  return (
                    <tr key={r.id}>
                      <td>{tpl ? <Link href={`/app/invoices/${tpl.id}`} className="strong-link mono">{tpl.label}</Link> : "—"}<div className="faint">{tpl?.client_name}</div></td>
                      <td>{EVERY_LABEL[r.every_months]}</td>
                      <td>{r.active ? fmtDate(r.next_on) : <span className="badge">Paused</span>}</td>
                      <td className="num">{tpl ? money(tpl.totals.total, tpl.currency) : "—"}</td>
                      <td className="hide-sm">{r.made}{r.last_number ? <span className="faint"> · last {labelFor(settings, "invoice", r.last_number)}</span> : null}</td>
                      <td>
                        <form action={scheduleControlAction} className="row" style={{ gap: 4, justifyContent: "flex-end" }}>
                          <input type="hidden" name="schedule" value={r.id} />
                          {r.active && <button className="btn btn-sm" name="intent" value="now">Create now</button>}
                          <button className="btn btn-sm btn-ghost" name="intent" value={r.active ? "pause" : "resume"}>{r.active ? "Pause" : "Resume"}</button>
                          <button className="btn btn-sm btn-ghost btn-icon" name="intent" value="delete" aria-label={`Stop repeating ${tpl?.label ?? ""}`}><Icon name="trash" size={13} /></button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
