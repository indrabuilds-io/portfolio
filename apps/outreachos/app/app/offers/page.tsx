import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { listOffers } from "@/lib/assist-data.ts";
import { offerQuestions, yearly } from "@/lib/assist.ts";

export const metadata = { title: "Offers" };

const money = (n: number | null, c: string) => (n === null ? "Not stated" : new Intl.NumberFormat("en", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n));
const CONTRACT = { employee: "Employee", contractor: "Contractor", unknown: "Not stated" } as const;

export default async function Offers() {
  const s = await auth.requireSession();
  const offers = await listOffers(s.workspaceId);
  const currencies = new Set(offers.filter((o) => o.amount !== null).map((o) => o.currency));
  const best = currencies.size === 1 ? Math.max(...offers.map((o) => yearly(o) ?? 0)) : null;
  return (
    <>
      <PageHead title="Offers" sub="Side by side, before you answer anyone." />
      {offers.length === 0 ? (
        <div className="card"><Empty icon="briefcase" title="No offers yet" sub="Add an offer from a job's Offer tab." /></div>
      ) : (
        <>
          {currencies.size > 1 && <p className="badge badge-warn" style={{ marginBottom: 12 }}>Offers are in different currencies ({[...currencies].join(", ")}). Pay is shown as written, not converted.</p>}
          <div className="card table-wrap" aria-label="Offer comparison">
            <table className="table offer-table">
              <thead><tr><th></th>{offers.map((o) => <th key={o.job_id}><Link href={`/app/jobs/${o.job_id}?tab=offer`} className="link-accent">{o.company}</Link><span className="faint" style={{ display: "block", fontWeight: 400 }}>{o.title}</span></th>)}</tr></thead>
              <tbody>
                <tr><th>Pay per year</th>{offers.map((o) => { const y = yearly(o); return <td key={o.job_id} className={best !== null && y === best && y > 0 ? "best" : ""}>{money(y, o.currency)}{o.period === "hour" && y !== null ? " (est.)" : ""}</td>; })}</tr>
                <tr><th>As offered</th>{offers.map((o) => <td key={o.job_id}>{o.amount === null ? "—" : `${money(o.amount, o.currency)} / ${o.period}`}</td>)}</tr>
                <tr><th>Contract</th>{offers.map((o) => <td key={o.job_id}>{CONTRACT[o.contract]}</td>)}</tr>
                <tr><th>Paid leave</th>{offers.map((o) => <td key={o.job_id}>{o.leave_days === null ? "Not stated" : `${o.leave_days} days`}</td>)}</tr>
                <tr><th>Hours</th>{offers.map((o) => <td key={o.job_id}>{o.hours || "Not stated"}</td>)}</tr>
                <tr><th>Benefits</th>{offers.map((o) => <td key={o.job_id}>{o.benefits || "Not stated"}</td>)}</tr>
                <tr><th>Answer by</th>{offers.map((o) => <td key={o.job_id}>{o.deadline ?? "Not stated"}</td>)}</tr>
                <tr><th>Still unclear</th>{offers.map((o) => <td key={o.job_id}>{offerQuestions(o).length - 1} question{offerQuestions(o).length - 1 === 1 ? "" : "s"} to ask</td>)}</tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
