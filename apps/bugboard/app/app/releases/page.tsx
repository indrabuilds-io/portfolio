import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { NewReleaseForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listProjects } from "@/lib/bugs.ts";
import { listReleases } from "@/lib/releases.ts";

export const metadata = { title: "Releases" };

const fmt = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function Releases() {
  const s = await auth.requireSession();
  const [list, projects] = await Promise.all([listReleases(s.workspaceId), listProjects(s.workspaceId)]);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHead title="Releases" sub="Which version a bug was found in, which version fixes it, and what broke again." />
      <div className="grid split-r">
        <div className="card" style={{ overflow: "hidden" }}>
          {list.length === 0 ? <Empty icon="tag" title="No releases yet" sub="Add the versions you ship, like 2.5.0." /> : (
            <div className="table-wrap">
              <table className="table" aria-label="Releases">
                <thead><tr><th>Release</th><th>Date</th><th className="num">Fixed</th><th className="num">Found</th><th className="num">Regressions</th></tr></thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={`/app/releases/${r.id}`} className="row strong-link" style={{ gap: 8 }}><span className="ref" style={{ ["--c" as string]: r.color }}>{r.key}</span><span className="mono">{r.version}</span></Link></td>
                      <td>{r.released_on && r.released_on <= today ? fmt(r.released_on) : <span className="badge badge-info">Upcoming</span>}</td>
                      <td className="num">{r.fixed}</td>
                      <td className="num">{r.found}</td>
                      <td className="num">{r.regressions ? <span className="badge badge-bad">{r.regressions}</span> : <span className="faint">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <section className="card card-pad stack" style={{ alignSelf: "start" }}>
          <h2 style={{ fontSize: 16 }}>Add a release</h2>
          <NewReleaseForm projects={projects} />
        </section>
      </div>
    </>
  );
}
