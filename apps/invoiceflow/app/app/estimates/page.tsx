import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { StatusBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { money } from "@/lib/money.ts";
import { listEstimates } from "@/lib/documents-data.ts";
import { newEstimateAction } from "../../actions.ts";

export const metadata = { title: "Estimates" };

export default async function Page() {
  const s = await auth.requireSession();
  const list = await listEstimates(s.workspaceId);
  return (
    <>
      <PageHead title="Estimates" sub={"Quotes for work you have not done yet. When the client agrees, turn one into an invoice in one click."}>
        <form action={newEstimateAction}><SubmitButton className="btn btn-primary"><Icon name="plus" /> New estimate</SubmitButton></form>
      </PageHead>
      <div className="card">
        {list.length === 0 ? <Empty icon="file" title="None yet" sub={"Make an estimate to quote a client."} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Number</th><th>Client</th><th className="hide-sm">Issued</th><th className="hide-sm">Valid until</th><th style={{ textAlign: "right" }}>Total</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/app/invoices/${i.id}`} className="strong-link mono">{i.label}</Link></td>
                    <td>{i.client_name ?? <span className="faint">No client</span>}</td>
                    <td className="hide-sm muted">{fmtDate(i.issue_date)}</td>
                    <td className="hide-sm muted">{fmtDate(i.due_date)}</td>
                    <td className="num" style={{ textAlign: "right" }}>{money(i.totals.total, i.currency)}</td>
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
