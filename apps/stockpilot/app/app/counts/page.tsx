import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { auth } from "@/lib/auth.ts";
import { listCounts } from "@/lib/counts.ts";
import { listLocations } from "@/lib/locations.ts";
import { startCountAction } from "../../actions.ts";

export const metadata = { title: "Stock counts" };

const when = (d: Date) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(d));

export default async function Counts() {
  const s = await auth.requireSession();
  const [counts, locs] = await Promise.all([listCounts(s.workspaceId), listLocations(s.workspaceId)]);
  return (
    <>
      <PageHead title="Stock counts" sub="Count what is really on the shelf, find out why it differs, and correct the records.">
        <form action={startCountAction} className="row" style={{ gap: 6 }}>
          <select className="select" name="location" aria-label="Location to count" style={{ width: "auto" }}>
            {locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <SubmitButton pending="Starting…">Start a count</SubmitButton>
        </form>
      </PageHead>
      <div className="card" style={{ overflow: "hidden" }}>
        {counts.length === 0 ? <Empty icon="check" title="No counts yet" sub="Start one for a location above." /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Count</th><th>Location</th><th>Counted</th><th>Differences</th><th>Status</th></tr></thead>
              <tbody>
                {counts.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/app/counts/${c.id}`} className="strong-link">#{c.number}</Link><div className="faint">{when(c.created_at)} · {c.user_name}</div></td>
                    <td>{c.location}</td>
                    <td>{c.counted}</td>
                    <td>{c.diffs ? <span className="badge badge-warn">{c.diffs}</span> : "—"}</td>
                    <td>{c.status === "applied" ? <span className="badge badge-ok">Applied</span> : <span className="badge">In progress</span>}</td>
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
