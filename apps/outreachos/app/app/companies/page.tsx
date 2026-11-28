import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { listCompanies } from "@/lib/g15.ts";

export const metadata = { title: "Companies" };
const HIRING = { hiring: "Hiring", paused: "Paused", unknown: "Not sure" } as const;

/** G15: one record per company you saved jobs from: website, background, hiring status, and whether you checked it is real. */
export default async function Companies() {
  const s = await auth.requireSession();
  const list = await listCompanies(s.workspaceId);
  return (
    <>
      <PageHead title="Companies" sub="Check a company is real before you apply: a website, what they do, and how you verified them." />
      {list.length === 0 ? <div className="card"><Empty icon="briefcase" title="No companies yet" sub="They appear here when you save a job." /></div> : (
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="table" aria-label="Companies">
            <thead><tr><th>Company</th><th>Jobs</th><th>Hiring</th><th>Checked</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/app/companies/${c.id}`} className="strong-link">{c.name}</Link>{c.website && <div className="faint" style={{ fontSize: 12.5 }}>{c.website.replace(/^https:\/\//, "")}</div>}</td>
                  <td>{c.jobs}</td>
                  <td>{HIRING[c.hiring]}</td>
                  <td>{c.verified ? <span className="badge badge-ok" title={c.verify_note}><Icon name="check" size={12} /> Verified</span> : <span className="badge">Not checked</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
