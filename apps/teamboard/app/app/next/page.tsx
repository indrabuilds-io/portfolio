import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { DueChip, PriorityDot } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { nextBestActions } from "@/lib/plan.ts";

export const metadata = { title: "My next best action" };

export default async function NextBestAction() {
  const s = await auth.requireSession();
  const r = await nextBestActions(s.workspaceId, s.userId);
  const href = (t: { project_id: string; id: string }) => `/app/p/${t.project_id}?task=${t.id}`;
  return (
    <>
      <PageHead title="My next best action" sub="Your open tasks in the order that helps most: deadlines, priority, and work that unblocks teammates." />
      <div className="grid nba-grid" style={{ alignItems: "start" }}>
        <section className="card" style={{ overflow: "hidden" }} aria-label="Ranked next steps">
          {r.next.length === 0 ? (
            <Empty icon="check" title="Nothing you can start right now" sub={r.blocked.length ? "Everything left is waiting for someone else." : "No open tasks are assigned to you."} />
          ) : r.next.map((x, i) => (
            <Link key={x.task.id} href={href(x.task)} className="nba">
              <span className="nba-rank" aria-hidden="true">{i + 1}</span>
              <span style={{ minWidth: 0 }}>
                <span className="row" style={{ gap: 8 }}>
                  <PriorityDot priority={x.task.priority} />
                  <strong className="ellipsis">{x.task.title}</strong>
                </span>
                <span className="faint" style={{ fontSize: 13 }}>{x.task.project_name}</span>
                <span className="reasons">
                  {x.reasons.map((why) => <span key={why} className="badge">{why}</span>)}
                </span>
              </span>
              <DueChip due={x.task.due_date} />
            </Link>
          ))}
        </section>

        <div className="stack">
          <section className="card card-pad stack" style={{ gap: 10 }} aria-label="Blocked work">
            <h2 style={{ fontSize: 15 }} className="row"><Icon name="x" size={15} /> Blocked ({r.blocked.length})</h2>
            {r.blocked.length === 0 ? <p className="faint" style={{ fontSize: 13 }}>None of your tasks are waiting for others.</p> : r.blocked.map((b) => (
              <div key={b.task.id} className="stack" style={{ gap: 2 }}>
                <Link href={href(b.task)} className="link-accent">{b.task.title}</Link>
                <span className="faint" style={{ fontSize: 13 }}>Waiting for {b.by.map((x) => `“${x.title}”`).join(", ")}</span>
              </div>
            ))}
          </section>
          <section className="card card-pad stack" style={{ gap: 10 }} aria-label="Approaching deadlines">
            <h2 style={{ fontSize: 15 }} className="row"><Icon name="clock" size={15} /> Deadlines, next 7 days</h2>
            {r.deadlines.length === 0 ? <p className="faint" style={{ fontSize: 13 }}>No deadlines this week.</p> : r.deadlines.map((t) => (
              <Link key={t.id} href={href(t)} className="row between" style={{ gap: 8, fontSize: 14 }}>
                <span className="ellipsis">{t.title}</span><DueChip due={t.due_date} />
              </Link>
            ))}
          </section>
          <p className="faint" style={{ fontSize: 12.5 }}>
            How it ranks: late work first, then due today and soon, high priority, tasks others are waiting for, work already in progress,
            and milestones due within a week. Blocked tasks are left out until their blockers are done.
          </p>
        </div>
      </div>
    </>
  );
}
