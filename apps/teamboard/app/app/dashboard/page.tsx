import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { leadDashboard, memberDashboard, projectHealth } from "@/lib/dashboard.ts";
import { reassignAction } from "../../actions.ts";

export const metadata = { title: "Dashboard" };

const fmtWeek = (w: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${w}T00:00:00Z`));

/**
 * G7b: one page, three views by role. Owners and admins see the team (workload, rebalance suggestions, goals at risk,
 * cycles, activity). Members see their own week. Viewers see project health. Everyone sees project health at the end.
 */
export default async function Dashboard() {
  const s = await auth.requireSession();
  const lead = s.role === "owner" || s.role === "admin";
  const health = await projectHealth(s.workspaceId);
  const healthCard = (
    <section className="card card-pad stack" aria-labelledby="ph-h">
      <h2 id="ph-h" style={{ fontSize: 16 }}>Projects</h2>
      <ul className="dash-list">
        {health.map((p) => (
          <li key={p.id}>
            <Link href={`/app/p/${p.id}`} className="strong-link">{p.name}</Link>
            <span className="row" style={{ gap: 6 }}>
              <span className="faint">{p.total ? Math.round((p.done / p.total) * 100) : 0}% done</span>
              {p.late > 0 && <span className="badge badge-bad">{p.late} late</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  if (lead) {
    const d = await leadDashboard(s.workspaceId);
    const max = Math.max(1, ...d.weeks.map((w) => Math.max(w.created, w.done)));
    return (
      <>
        <PageHead title="Team dashboard" sub="Workload, risks and how the team is moving. Shown to owners and admins." />
        <div className="dash-grid">
          <section className="card card-pad stack" aria-labelledby="wl-h">
            <h2 id="wl-h" style={{ fontSize: 16 }}>Workload</h2>
            <ul className="dash-list">
              {d.load.map((p) => (
                <li key={p.id}><span><strong>{p.name}</strong> <span className="faint">{p.role}</span></span>
                  <span className="row" style={{ gap: 6 }}><span className="badge">{p.open} open</span>{p.late > 0 && <span className="badge badge-bad">{p.late} late</span>}<span className="faint">{p.done8} done in 8 weeks</span></span></li>
              ))}
            </ul>
            {d.unassigned > 0 && <p className="faint" style={{ margin: 0 }}>{d.unassigned} open task{d.unassigned === 1 ? " has" : "s have"} nobody assigned.</p>}
          </section>

          <section className="card card-pad stack" aria-labelledby="rb-h">
            <h2 id="rb-h" style={{ fontSize: 16 }}>Rebalance suggestions</h2>
            {d.suggestions.length === 0 ? <p className="muted" style={{ margin: 0 }}>The load is even enough. Nothing to move.</p> : (
              <ul className="dash-list" aria-label="Suggestions">
                {d.suggestions.map((x) => (
                  <li key={x.taskId} style={{ alignItems: "flex-start" }}>
                    <div style={{ minWidth: 0 }}><strong>{x.title}</strong><div className="faint" style={{ fontSize: 12.5 }}>{x.reason}</div></div>
                    <form action={reassignAction}>
                      <input type="hidden" name="taskId" value={x.taskId} /><input type="hidden" name="to" value={x.to} />
                      <button className="btn btn-sm" aria-label={`Move to ${d.names[x.to]}: “${x.title}”`}>Move to {d.names[x.to]}</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Only tasks nobody has started, that are not blocked and not high priority. Due within a week counts double.</p>
          </section>

          <section className="card card-pad stack" aria-labelledby="act-h">
            <h2 id="act-h" style={{ fontSize: 16 }}>Team activity, last 8 weeks</h2>
            <div className="bars" role="img" aria-label={`Tasks finished per week: ${d.weeks.map((w) => `${fmtWeek(w.week)} ${w.done}`).join(", ")}`}>
              {d.weeks.map((w) => (
                <div key={w.week} className="bar" title={`Week of ${fmtWeek(w.week)}: ${w.created} new, ${w.done} done`}>
                  <span className="b-new" style={{ height: `${(w.created / max) * 45}%` }} />
                  <span className="b-done" style={{ height: `${(w.done / max) * 45}%` }} />
                  <small>{fmtWeek(w.week)}</small>
                </div>
              ))}
            </div>
            <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
              <span className="legend-done">■</span> done · <span className="legend-new">■</span> new · {d.weeks.reduce((a, w) => a + w.done, 0)} done, {d.weeks.reduce((a, w) => a + w.created, 0)} created
              {d.medianDays !== null && ` · a task takes ${d.medianDays} day${d.medianDays === 1 ? "" : "s"} from creation to done (median)`}
            </p>
          </section>

          <section className="card card-pad stack" aria-labelledby="risk-h">
            <h2 id="risk-h" style={{ fontSize: 16 }}>Goals at risk and current cycles</h2>
            {d.goalsAtRisk.length === 0 && d.cycles.length === 0 && <p className="muted" style={{ margin: 0 }}>No goal is at risk and no cycle is running.</p>}
            <ul className="dash-list">
              {d.goalsAtRisk.map((g) => (
                <li key={g.id}><span className="row" style={{ gap: 6, minWidth: 0 }}><Icon name="star" size={13} /> <Link href={`/app/p/${g.project_id}`} className="strong-link">{g.title}</Link> <span className="faint">{g.project}</span></span>
                  <span className="badge badge-bad" title={g.health.why}>{g.health.state === "late" ? "Late" : "At risk"} · {g.health.pct}%</span></li>
              ))}
              {d.cycles.map((c) => (
                <li key={c.id}><span className="row" style={{ gap: 6, minWidth: 0 }}><Icon name="clock" size={13} /> <Link href={`/app/p/${c.project_id}?cycle=${c.id}`} className="strong-link">{c.name}</Link> <span className="faint">{c.project}</span></span>
                  <span className={`badge ${c.pace.behind ? "badge-bad" : ""}`}>{c.pace.workPct}% done · {c.pace.daysLeft} days left</span></li>
              ))}
            </ul>
          </section>
          {healthCard}
        </div>
      </>
    );
  }

  if (s.role === "member") {
    const d = await memberDashboard(s.workspaceId, s.userId);
    return (
      <>
        <PageHead title="My dashboard" sub="Your week at a glance." />
        <div className="dash-grid">
          <section className="card card-pad stack" aria-labelledby="me-h">
            <h2 id="me-h" style={{ fontSize: 16 }}>This week</h2>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span className="badge">{d.open} open</span>
              <span className={`badge ${d.late.length ? "badge-bad" : "badge-ok"}`}>{d.late.length} late</span>
              <span className="badge badge-ok">{d.doneThisWeek} done this week</span>
            </div>
            <Link href="/app/next" className="btn btn-sm" style={{ justifySelf: "start" }}><Icon name="bolt" size={14} /> What to do next</Link>
          </section>
          <section className="card card-pad stack" aria-labelledby="cy-h">
            <h2 id="cy-h" style={{ fontSize: 16 }}>My tasks in current cycles</h2>
            {d.inCycle.length === 0 ? <p className="muted" style={{ margin: 0 }}>None of your open tasks is in a running cycle.</p> : (
              <ul className="dash-list">{d.inCycle.map((t) => <li key={t.id}><Link href={`/app/p/${t.project_id}?task=${t.id}`} className="strong-link">{t.title}</Link><span className="faint">{t.project}</span></li>)}</ul>
            )}
          </section>
          {healthCard}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title="Dashboard" sub="Project health. You have view-only access." />
      <div className="dash-grid">{healthCard}</div>
    </>
  );
}
