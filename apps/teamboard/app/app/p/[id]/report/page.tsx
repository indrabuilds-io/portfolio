import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { DueChip, Initials } from "@/components/bits.tsx";
import { ClaudeSummary } from "@/components/report-forms.tsx";
import { myRatings } from "@p10/core/ai-feedback.ts";
import { auth } from "@/lib/auth.ts";
import { projectReport } from "@/lib/report.ts";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Project report" };

const STATE = { healthy: "Healthy", attention: "Needs attention", "at-risk": "At risk" } as const;
const MS = { done: "Done", late: "Late", "at-risk": "At risk", "on-track": "On track", empty: "No tasks" } as const;

export default async function Report({ params }: Props) {
  const s = await auth.requireSession();
  const { id } = await params;
  const r = await projectReport(s.workspaceId, id);
  if (!r) notFound();
  const done = r.tasks.filter((t) => t.done).length;
  const pct = r.tasks.length ? Math.round((done / r.tasks.length) * 100) : 0;
  const max = Math.max(1, ...r.weeks.map((w) => Math.max(w.done, w.created)));
  const taskHref = (taskId: string) => `/app/p/${id}?task=${taskId}`;
  return (
    <>
      <header className="page-head" style={{ alignItems: "center" }}>
        <div className="row" style={{ gap: 14 }}>
          <Link href={`/app/p/${id}`} className="btn btn-ghost btn-icon" aria-label="Back to the board"><Icon name="arrowLeft" /></Link>
          <span className="proj-dot" style={{ background: r.project.color }} />
          <div>
            <h1 className="page-title" style={{ fontSize: 24 }}>{r.project.name} · Report</h1>
            <p className="faint">Health, deadline risks and progress, worked out from the board right now.</p>
          </div>
        </div>
      </header>

      <div className="grid report-top">
        <section className={`card card-pad health health-${r.health.state}`} aria-label="Project health">
          <div className="health-score" aria-label={`Health score ${r.health.score} out of 100`}>
            <strong>{r.health.score}</strong><span>/100</span>
          </div>
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            <span className="badge health-badge">{STATE[r.health.state]}</span>
            {r.health.factors.length === 0 ? <p className="muted">Nothing late, blocked or at risk.</p> : (
              <ul className="factors">
                {r.health.factors.map((f) => <li key={f.label}><span>{f.label}</span><span className="faint">{f.points}</span></li>)}
              </ul>
            )}
          </div>
        </section>
        <section className="card card-pad"><ClaudeSummary projectId={id} builtIn={r.summary} canUseAi={r.canUseAi} rating={(await myRatings(s, "project_summary", [`p-${id}`]))[`project_summary:p-${id}`] ?? 0} /></section>
      </div>

      <div className="grid cols-4" style={{ margin: "16px 0" }}>
        {([["Done", `${pct}%`, `${done} of ${r.tasks.length} tasks`], ["Open", String(r.tasks.length - done), `${r.blockedCount} blocked`],
          ["Deadline risks", String(r.risks.length), `${r.risks.filter((x) => x.level === "high").length} high`],
          ["Finished (7 days)", String(r.weeks.at(-1)?.done ?? 0), `${r.weeks.at(-1)?.created ?? 0} added`]] as const).map(([l, v, h]) => (
          <div key={l} className="card stat"><div className="stat-label">{l}</div><div className="stat-value">{v}</div><div className="faint" style={{ fontSize: 12.5 }}>{h}</div></div>
        ))}
      </div>

      <div className="grid report-grid">
        <section className="card card-pad stack" aria-label="Deadline risks">
          <h2 style={{ fontSize: 16 }}>Deadline risks</h2>
          {r.risks.length === 0 ? <p className="muted">No deadline in the next 7 days looks at risk.</p> : r.risks.map((x) => (
            <Link key={x.task.id} href={taskHref(x.task.id)} className="risk-row">
              <span className={`badge ${x.level === "high" ? "badge-bad" : "risk-med"}`}>{x.level === "high" ? "High" : "Medium"}</span>
              <span style={{ minWidth: 0 }}>
                <strong className="ellipsis" style={{ display: "block" }}>{x.task.title}</strong>
                <span className="faint" style={{ fontSize: 13 }}>{x.reasons.join(" · ")}</span>
              </span>
              <DueChip due={x.task.due_date} />
            </Link>
          ))}
        </section>

        <div className="stack">
          <section className="card card-pad stack" aria-label="Weekly progress">
            <h2 style={{ fontSize: 16 }}>Last 6 weeks</h2>
            <div className="wk-bars" role="img" aria-label={`Tasks finished per week: ${r.weeks.map((w) => w.done).join(", ")}`}>
              {r.weeks.map((w) => (
                <div key={w.label} className="wk" title={`Week of ${w.label}: ${w.done} finished, ${w.created} added`}>
                  <div className="wk-pair">
                    <span className="wk-done" style={{ height: `${(w.done / max) * 100}%` }} />
                    <span className="wk-new" style={{ height: `${(w.created / max) * 100}%` }} />
                  </div>
                  <span className="faint">{w.label}</span>
                </div>
              ))}
            </div>
            <div className="row faint" style={{ gap: 14, fontSize: 12.5 }}>
              <span><i className="lg lg-done" /> Finished</span><span><i className="lg lg-new" /> Added</span>
            </div>
          </section>

          <section className="card card-pad stack" aria-label="Milestone status">
            <h2 style={{ fontSize: 16 }}>Milestones</h2>
            {r.milestones.length === 0 ? <p className="muted">No milestones yet.</p> : r.milestones.map((m) => (
              <div key={m.id} className="stack" style={{ gap: 4 }}>
                <div className="row between"><strong>{m.name}</strong><span className={`badge ms-${m.health.state}-b`}>{MS[m.health.state]}</span></div>
                <div className="progress"><span style={{ width: `${m.health.pct}%` }} /></div>
                <span className="faint" style={{ fontSize: 12.5 }}>{m.health.done}/{m.health.total} done · {m.health.why}</span>
              </div>
            ))}
          </section>

          <section className="card card-pad stack" aria-label="Workload">
            <h2 style={{ fontSize: 16 }}>Workload</h2>
            {r.workload.map((p) => (
              <div key={p.name} className="row between" style={{ gap: 8 }}>
                <span className="row" style={{ gap: 8 }}><Initials name={p.name} small />{p.name}</span>
                <span className="faint" style={{ fontSize: 13 }}>
                  {p.open} open{p.late ? <> · <span style={{ color: "var(--bad)" }}>{p.late} late</span></> : null} · {p.doneWeek} done this week
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
