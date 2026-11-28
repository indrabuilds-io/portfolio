import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { StatusBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings, listClients, listInvoices } from "@/lib/invoices.ts";
import { listTemplates } from "@/lib/g12.ts";
import { money, sumByCurrency, type Status } from "@/lib/money.ts";
import { deleteTemplateAction, fromTemplateAction, newInvoiceAction } from "../../actions.ts";

export const metadata = { title: "Invoices" };

const FILTERS: [string, string, Status[]][] = [
  ["all", "All", []], ["open", "Unpaid", ["sent", "partial", "overdue"]], ["overdue", "Overdue", ["overdue"]],
  ["paid", "Paid", ["paid"]], ["draft", "Drafts", ["draft"]],
];

export default async function Invoices({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const s = await auth.requireSession();
  const show = (await searchParams).show ?? "all";
  const [all, settings, templates, clients] = await Promise.all([listInvoices(s.workspaceId), getSettings(s.workspaceId), listTemplates(s.workspaceId), listClients(s.workspaceId)]);
  const f = FILTERS.find((x) => x[0] === show) ?? FILTERS[0]!;
  const list = f[2].length ? all.filter((i) => f[2].includes(i.status)) : all;
  return (
    <>
      <PageHead title="Invoices" sub={`${list.length} shown · ${sumByCurrency(list.filter((i) => i.status !== "void").map((i) => ({ currency: i.currency, amount: i.balance })), settings.currency).text} still owed`}>
        <nav className="tabs" aria-label="Filter invoices">
          {FILTERS.map(([k, label]) => <Link key={k} href={`/app/invoices?show=${k}`} aria-current={show === k}>{label}</Link>)}
        </nav>
        <Link href="/app/credits" className="btn">Credit notes</Link>
        <details className="pop">
          <summary className="btn">From template</summary>
          <div className="card card-pad pop-body stack" style={{ width: 380 }} aria-label="Invoice templates">
            {templates.length === 0 && <p className="faint" style={{ margin: 0 }}>No templates yet. Open an invoice and use “Save as template”.</p>}
            {templates.map((t) => (
              <div key={t.id} className="stack" style={{ gap: 6 }}>
                <div className="row between"><strong>{t.name}</strong><span className="faint">{t.lines.length} line{t.lines.length === 1 ? "" : "s"}</span></div>
                <div className="row" style={{ gap: 6 }}>
                  <form action={fromTemplateAction} className="row" style={{ gap: 6, flex: 1 }}>
                    <input type="hidden" name="template" value={t.id} />
                    <select className="select" name="clientId" aria-label={`Client for ${t.name}`} defaultValue="">
                      <option value="">No client yet</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.currency ? ` (${c.currency})` : ""}</option>)}
                    </select>
                    <SubmitButton className="btn btn-sm btn-primary" pending="Creating…">Use</SubmitButton>
                  </form>
                  <form action={deleteTemplateAction}>
                    <input type="hidden" name="template" value={t.id} />
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete template ${t.name}`}><Icon name="trash" size={13} /></button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </details>
        <form action={newInvoiceAction}><SubmitButton className="btn btn-primary"><Icon name="plus" /> New invoice</SubmitButton></form>
      </PageHead>
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="file" title="No invoices here" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Invoice</th><th>Client</th><th className="hide-sm">Issued</th><th className="hide-sm">Due</th><th style={{ textAlign: "right" }}>Total</th><th className="hide-sm" style={{ textAlign: "right" }}>Owed</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/app/invoices/${i.id}`} className="strong-link mono">{i.label}</Link></td>
                    <td>{i.client_name ?? <span className="faint">No client</span>}</td>
                    <td className="hide-sm muted">{fmtDate(i.issue_date)}</td>
                    <td className="hide-sm muted">{fmtDate(i.due_date)}</td>
                    <td className="num" style={{ textAlign: "right" }}>{money(i.totals.total, i.currency)}</td>
                    <td className="hide-sm num" style={{ textAlign: "right" }}>{i.status === "void" ? "—" : money(i.balance, i.currency)}</td>
                    <td><StatusBadge status={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
