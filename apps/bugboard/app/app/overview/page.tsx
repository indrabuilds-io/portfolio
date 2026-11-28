import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Avatar, hours } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { members, overview } from "@/lib/bugs.ts";
import { PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL } from "@/lib/flow.ts";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const s = await auth.requireSession();
  const [{ k, byPriority, byStatus, days }, team] = await Promise.all([overview(s.workspaceId), members(s.workspaceId)]);
  const top = Math.max(1, ...days.map((d) => Math.max(d.opened, d.closed)));
  const openTotal = Math.max(1, PRIORITIES.reduce((a, p) => a + (byPriority[p] ?? 0), 0));
  const load = Math.max(1, ...team.map((m) => m.open_count + m.fixed_count));
  return (
    <>
      <PageHead title="Overview" sub="How the bug count is moving and who is carrying the work." />
      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <Link href="/app" className="card stat lift"><div className="stat-label">Open bugs</div><div className="stat-value">{k.open}</div></Link>
        <Link href="/app?priority=critical" className={`card stat lift ${k.critical ? "tone-bad" : ""}`}>
          <div className="stat-label">Critical open</div><div className="stat-value">{k.critical}</div>
        </Link>
        <Link href="/app?view=verify" className={`card stat lift ${k.verify ? "tone-warn" : ""}`}>
          <div className="stat-label">Waiting for a check</div><div className="stat-value">{k.verify}</div>
        </Link>
        <div className="card stat tone-ok"><div className="stat-label">Average time to fix</div><div className="stat-value">{k.avg_fix_hours ? hours(k.avg_fix_hours) : "—"}</div></div>
      </div>

      <div className="grid overview-grid">
        <section className="card card-pad stack" aria-label="Last 14 days">
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 17 }}>Last 14 days</h2>
            <div className="legend"><span><i className="lg-o" />Reported ({k.new_week} this week)</span><span><i className="lg-c" />Closed ({k.closed_week} this week)</span></div>
          </div>
          <div className="bars" role="img" aria-label={`Bugs reported and closed per day. ${k.new_week} reported and ${k.closed_week} closed in the last 7 days.`}>
            {days.map((d) => (
              <div key={d.day} className="bar" title={`${d.day}: ${d.opened} reported, ${d.closed} closed`}>
                <span className="o" style={{ height: `${(d.opened / top) * 100}%` }} />
                <span className="c" style={{ height: `${(d.closed / top) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="bar-labels" aria-hidden="true">
            {days.map((d, i) => <span key={d.day}>{i % 2 === 1 ? new Date(d.day).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span>)}
          </div>
        </section>

        <section className="card card-pad stack" aria-label="Open by priority">
          <h2 style={{ fontSize: 17 }}>Open by priority</h2>
          {PRIORITIES.map((p) => (
            <Link key={p} href={`/app?priority=${p}`} className="meter-row">
              <span className={`prio prio-${p}`}><span className="prio-bars" aria-hidden="true"><i /><i /><i /></span>{PRIORITY_LABEL[p]}</span>
              <span className="meter"><span className={`m-${p}`} style={{ width: `${((byPriority[p] ?? 0) / openTotal) * 100}%` }} /></span>
              <strong className="num">{byPriority[p] ?? 0}</strong>
            </Link>
          ))}
          <h2 style={{ fontSize: 17, marginTop: 8 }}>All bugs by status</h2>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {STATUSES.map((st) => <span key={st} className="badge">{STATUS_LABEL[st]}: {byStatus[st] ?? 0}</span>)}
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 16, overflow: "hidden" }} aria-label="Team load">
        <div className="card-pad" style={{ paddingBottom: 8 }}><h2 style={{ fontSize: 17 }}>Team load</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Person</th><th>Open</th><th>Waiting for a check</th><th style={{ width: "40%" }}>Load</th></tr></thead>
            <tbody>
              {team.map((m) => (
                <tr key={m.id}>
                  <td><span className="row" style={{ gap: 8 }}><Avatar name={m.name} />{m.name}{m.id === s.userId && <span className="faint">(you)</span>}</span></td>
                  <td className="num">{m.open_count}</td>
                  <td className="num">{m.fixed_count}</td>
                  <td>
                    <span className="meter">
                      <span className="m-high" style={{ width: `${(m.open_count / load) * 100}%` }} />
                      <span className="m-fixed" style={{ width: `${(m.fixed_count / load) * 100}%` }} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
