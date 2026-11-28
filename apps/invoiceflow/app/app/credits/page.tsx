import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { StatusBadge, fmtDate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { money } from "@/lib/money.ts";
import { listCredits } from "@/lib/documents-data.ts";

export const metadata = { title: "Credit notes" };

export default async function Page() {
  const s = await auth.requireSession();
  const list = await listCredits(s.workspaceId);
  return (
    <>
      <PageHead title="Credit notes" sub={"Money taken off an invoice, for example a discount agreed later. Start one from the invoice."}>
        <Link href="/app/invoices?show=open" className="btn"><Icon name="file" /> Unpaid invoices</Link>
      </PageHead>
      <div className="card">
        {list.length === 0 ? <Empty icon="file" title="None yet" sub={"Open an unpaid invoice and choose “Issue a credit note”."} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Number</th><th>Client</th><th className="hide-sm">Issued</th><th className="hide-sm">Credits</th><th style={{ textAlign: "right" }}>Total</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/app/invoices/${i.id}`} className="strong-link mono">{i.label}</Link></td>
                    <td>{i.client_name ?? <span className="faint">No client</span>}</td>
                    <td className="hide-sm muted">{fmtDate(i.issue_date)}</td>
                    <td className="hide-sm muted">{i.related_label ?? "—"}</td>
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
