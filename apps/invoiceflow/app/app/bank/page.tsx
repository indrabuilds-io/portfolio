import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { fmtDate } from "@/components/bits.tsx";
import { LineChoices, StatementUpload } from "@/components/g12b.tsx";
import { auth } from "@/lib/auth.ts";
import { bankCounts, bankLines } from "@/lib/g12b.ts";
import { getSettings } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";

export const metadata = { title: "Bank matching" };

const TABS = [["open", "To match"], ["matched", "Matched"], ["ignored", "Ignored"], ["all", "All"]] as const;

/** G12b reconciliation: money in the bank statement next to the payments recorded in InvoiceFlow. */
export default async function Bank({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const s = await auth.requireSession();
  const want = (await searchParams).show;
  const show = TABS.find(([k]) => k === want)?.[0] ?? "open";
  const [rows, counts, settings] = await Promise.all([bankLines(s.workspaceId, show), bankCounts(s.workspaceId), getSettings(s.workspaceId)]);
  return (
    <>
      <PageHead title="Bank matching" sub={`${counts.open} to match · ${counts.matched} matched · ${counts.ignored} ignored`} />
      <section className="card card-pad" style={{ marginBottom: 14 }} aria-label="Import a statement">
        <StatementUpload currency={settings.currency} />
      </section>
      <nav className="tabs" aria-label="Statement lines" style={{ marginBottom: 12 }}>
        {TABS.map(([k, label]) => <Link key={k} href={`/app/bank?show=${k}`} aria-current={show === k}>{label}{k !== "all" ? ` (${counts[k]})` : ""}</Link>)}
      </nav>
      <div className="card">
        {rows.length === 0 ? <Empty icon="check" title={show === "open" ? "Nothing to match" : "No lines here"} sub={show === "open" ? "Import a statement to compare it with your payments." : undefined} /> : (
          <div className="table-wrap">
            <table className="table" aria-label="Statement lines">
              <thead><tr><th>Date</th><th>Bank text</th><th className="num">Amount</th><th>Match</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const label = `${fmtDate(r.booked_on)} ${money(r.amount_cents, r.currency)}`;
                  return (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{fmtDate(r.booked_on)}</td>
                      <td className="ellipsis" style={{ maxWidth: 280 }} title={r.description}>{r.description}</td>
                      <td className="num"><strong>{money(r.amount_cents, r.currency)}</strong></td>
                      <td>
                        {r.status === "matched" && <div style={{ marginBottom: 4 }}><span className="badge badge-ok">Matched</span> {r.invoice_id && <Link href={`/app/invoices/${r.invoice_id}`} className="mono strong-link">{r.invoice_label}</Link>} <span className="faint">by {r.decided_by}</span></div>}
                        {r.status === "ignored" && <div style={{ marginBottom: 4 }}><span className="badge">Ignored</span> <span className="faint">by {r.decided_by}</span></div>}
                        <LineChoices line={r.id} status={r.status} label={label}
                          suggestions={r.suggestions.map((g) => (g.kind === "payment" ? { kind: "payment" as const, paymentId: g.paymentId, label: g.label, why: g.why } : { kind: "invoice" as const, invoiceId: g.invoiceId, label: g.label, why: g.why }))} />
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
