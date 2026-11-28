import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { Initials } from "@/components/bits.tsx";
import { NewProjectForm } from "@/components/task.tsx";
import { auth } from "@/lib/auth.ts";
import { listProjects, myTasks, recentActivity } from "@/lib/board.ts";
import { nextBestActions } from "@/lib/plan.ts";
import { listTemplates } from "@/lib/collab.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { leadDashboard } from "@/lib/dashboard.ts";

export const metadata = { title: "Projects" };

export default async function Projects() {
  const s = await auth.requireSession();
  const [projects, mine, activity, nba] = await Promise.all([
    listProjects(s.workspaceId),
    myTasks(s.workspaceId, s.userId),
    recentActivity(s.workspaceId, undefined, 6),
    nextBestActions(s.workspaceId, s.userId),
  ]);
  const [templates, lead] = await Promise.all([listTemplates(s.workspaceId), leadDashboard(s.workspaceId)]);
  const most = Math.max(1, ...lead.load.map((l) => l.open));
  const top = nba.next[0];
  const today = new Date().toISOString().slice(0, 10);
  const dueSoon = mine.filter((t) => t.due_date && t.due_date <= today).length;
  return (
    <>
      <OnboardingSlot />
      <PageHead title={`Good to see you, ${s.name.split(" ")[0]}`} sub={`${mine.length} tasks on your plate · ${dueSoon} due today or late`}>
        <details className="add-col">
          <summary className="btn btn-primary"><Icon name="plus" /> New project</summary>
          <div className="card card-pad add-col-pop" style={{ width: 340 }}>
            <NewProjectForm templates={templates} />
          </div>
        </details>
      </PageHead>
      {top && (
        <section className="card card-pad nba-hero" aria-label="Your next best action">
          <span className="nba-rank" aria-hidden="true"><Icon name="bolt" size={15} /></span>
          <div style={{ minWidth: 0 }}>
            <p className="faint" style={{ fontSize: 12.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em" }}>Your next best action</p>
            <Link href={`/app/p/${top.task.project_id}?task=${top.task.id}`} className="t-strong">{top.task.title}</Link>
            <p className="faint" style={{ fontSize: 13 }}>{top.task.project_name} · {top.reasons.join(" · ")}</p>
          </div>
          <Link href="/app/next" className="btn btn-sm">
            See all {nba.next.length}{nba.blocked.length ? ` · ${nba.blocked.length} blocked` : ""} <Icon name="arrowRight" size={14} />
          </Link>
        </section>
      )}

      <div className="grid cols-2 tb-cards">
        <section className="card" aria-labelledby="tb-blocked-h">
          <h2 id="tb-blocked-h" className="tb-h">Blocked</h2>
          {nba.blocked.length === 0 ? <p className="tb-allgood"><Icon name="check" size={15} /> Nothing of yours is waiting on others.</p> : (
            <ul className="tb-list">{nba.blocked.slice(0, 4).map((b) => (
              <li key={b.task.id}><span className="tb-main"><strong>{b.task.title}</strong><span className="faint">Waiting on {b.by.map((x) => x.title).join(", ")}</span></span></li>
            ))}</ul>
          )}
        </section>
        <section className="card" aria-labelledby="tb-load-h">
          <h2 id="tb-load-h" className="tb-h">Team workload</h2>
          <ul className="tb-load">
            {lead.load.slice(0, 5).map((l) => (
              <li key={l.id}><Initials name={l.name} small /><span className="tb-name">{l.name}</span>
                <span className="tb-bar"><span style={{ width: `${(l.open / most) * 100}%` }} /></span>
                <strong>{l.open}</strong>{l.late > 0 ? <span className="badge badge-bad tb-late">{l.late} late</span> : <span className="tb-late" />}</li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid cols-3">
        {projects.map((p) => {
          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
          return (
            <Link key={p.id} href={`/app/p/${p.id}`} className="card proj-card lift" style={{ "--pc": p.color } as React.CSSProperties}>
              <div className="proj-band" />
              <div className="stack" style={{ gap: 10, padding: 20 }}>
                <h2 style={{ fontSize: 18 }}>{p.name}</h2>
                <p className="muted" style={{ fontSize: 14, minHeight: 42 }}>{p.description}</p>
                <div>
                  <div className="row between faint" style={{ marginBottom: 6 }}>
                    <span>{p.done} of {p.total} done</span><strong>{pct}%</strong>
                  </div>
                  <div className="progress"><span style={{ width: `${pct}%`, background: p.color }} /></div>
                </div>
                <div className="row between">
                  <div className="row" style={{ gap: 3 }}>
                    {p.members.slice(0, 4).map((m) => <Initials key={m} name={m} small />)}
                  </div>
                  {p.overdue > 0 ? <span className="badge badge-bad">{p.overdue} late</span> : <span className="badge badge-ok">On track</span>}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      <section className="card card-pad stack" style={{ marginTop: 20, gap: 8 }}>
        <h2 style={{ fontSize: 15 }}>Latest across projects</h2>
        {activity.length === 0 && <p className="faint">Nothing yet.</p>}
        {activity.map((a, i) => (
          <p key={i} className="muted" style={{ fontSize: 14 }}>
            <strong style={{ color: "var(--text)" }}>{a.user_name}</strong> {a.text}
          </p>
        ))}
      </section>
    </>
  );
}
