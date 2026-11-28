import { PageHead } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { overview } from "@/lib/tickets.ts";
import { repeatedInWorkspace } from "@/lib/insights.ts";
import { runEscalations } from "@/lib/alerts.ts";

export const metadata = { title: "Overview" };

const PRIO = ["urgent", "high", "normal", "low"] as const;
const PRIO_COLOR = { urgent: "var(--bad)", high: "var(--warn)", normal: "var(--accent)", low: "var(--text-3)" };

export default async function Overview() {
  const s = await auth.requireSession();
  await runEscalations(s.workspaceId);
  const [o, repeated] = await Promise.all([overview(s.workspaceId), repeatedInWorkspace(s.workspaceId)]);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const quality: [string, string, string][] = [
    ["Customer rating", o.avgRating === null ? "—" : `${o.avgRating.toFixed(1)} / 5`, `${o.ratings} rating${o.ratings === 1 ? "" : "s"}, 30 days`],
    ["Satisfied (4–5)", pct(o.satisfied, o.ratings), `${o.satisfied} of ${o.ratings} ratings`],
    ["Reopen rate", pct(o.reopened, o.finished), `${o.reopened} of ${o.finished} solved tickets re-opened`],
    ["Escalated (7 days)", String(o.escalatedWeek), "first reply was late"],
  ];
  const max = Math.max(1, ...o.days.map((d) => Math.max(d.created, d.solved)));
  const fmtH = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);
  const totalOpen = PRIO.reduce((a, p) => a + (o.byPriority[p] ?? 0), 0) || 1;
  const stats: [string, string][] = [
    ["Open tickets", String(o.open)],
    ["Unassigned", String(o.unassigned)],
    ["Avg. first reply", fmtH(o.avgFirstHours)],
    ["Solved (7 days)", String(o.solvedWeek)],
  ];
  return (
    <>
      <PageHead title="Overview" sub="How support is doing this week" />
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {stats.map(([label, value]) => (
          <div key={label} className="card stat">
            <div className="stat-label">{label}</div>
            <div className="stat-value">{value}</div>
          </div>
        ))}
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {quality.map(([label, value, hint]) => (
          <div key={label} className="card stat">
            <div className="stat-label">{label}</div>
            <div className="stat-value">{value}</div>
            <div className="faint" style={{ fontSize: 12.5 }}>{hint}</div>
          </div>
        ))}
      </div>
      <div className="grid overview-grid">
        <section className="card card-pad stack">
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 16 }}>New and solved, last 14 days</h2>
            <div className="legend">
              <span><i style={{ background: "var(--accent)" }} />New</span>
              <span><i style={{ background: "var(--ok)" }} />Solved</span>
            </div>
          </div>
          <div className="bars" role="img" aria-label={`New tickets per day: ${o.days.map((d) => d.created).join(", ")}`}>
            {o.days.map((d) => (
              <div key={String(d.day)} className="bar" title={`${new Date(d.day).toDateString()}: ${d.created} new, ${d.solved} solved`}>
                <span className="c" style={{ height: `${(d.created / max) * 100}%` }} />
                <span className="s" style={{ height: `${(d.solved / max) * 60}%` }} />
              </div>
            ))}
          </div>
          <div className="bar-labels">
            {o.days.map((d, i) => <span key={i}>{i % 2 === 1 ? new Date(d.day).getUTCDate() : ""}</span>)}
          </div>
        </section>
        <section className="card card-pad stack">
          <h2 style={{ fontSize: 16 }}>Open by priority</h2>
          {PRIO.map((p) => (
            <div key={p} className="stack" style={{ gap: 6 }}>
              <div className="row between">
                <span style={{ textTransform: "capitalize" }}>{p}</span>
                <strong>{o.byPriority[p] ?? 0}</strong>
              </div>
              <div className="progress">
                <span style={{ width: `${((o.byPriority[p] ?? 0) / totalOpen) * 100}%`, background: PRIO_COLOR[p] }} />
              </div>
            </div>
          ))}
          <p className={o.overdue ? "badge badge-bad" : "badge badge-ok"} style={{ justifySelf: "start", marginTop: 6 }}>
            {o.overdue ? `${o.overdue} past the first-reply target` : "No late first replies"}
          </p>
        </section>
      </div>
      <div className="grid overview-grid" style={{ marginTop: 16 }}>
        <section className="card card-pad stack" aria-label="Repeated questions">
          <div>
            <h2 style={{ fontSize: 16 }}>Repeated questions, last 30 days</h2>
            <p className="faint" style={{ fontSize: 13 }}>Tickets that ask the same thing. An article answers them once for everyone.</p>
          </div>
          {repeated.length === 0 ? <p className="muted">No repeated questions right now.</p> : repeated.map((g) => (
            <div key={g.tickets[0]!.number} className="repeat">
              <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
                <strong>{g.tickets.length} tickets{g.words.length ? ` about “${g.words.join(" ")}”` : ""}</strong>
                {g.article
                  ? <span className="badge badge-ok"><Icon name="check" size={12} /> Covered by “{g.article.title}”</span>
                  : <Link href="/app/kb/new" className="btn btn-sm"><Icon name="plus" size={14} /> Write an article</Link>}
              </div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                {g.tickets.slice(0, 5).map((t) => (
                  <Link key={t.number} href={`/app/t/${t.number}`} className="badge">#{t.number} {t.subject}</Link>
                ))}
              </div>
            </div>
          ))}
        </section>
        <section className="card card-pad stack" aria-label="Recent ratings">
          <h2 style={{ fontSize: 16 }}>Recent ratings</h2>
          {o.recentRatings.length === 0 ? <p className="muted">No ratings yet. Customers can rate a ticket once it is solved.</p> : o.recentRatings.map((r) => (
            <Link key={r.number} href={`/app/t/${r.number}`} className="other-ticket" style={{ alignItems: "flex-start" }}>
              <span className="badge" style={{ flex: "none" }}><Icon name="star" size={12} /> {r.rating}/5</span>
              <span style={{ minWidth: 0 }}><strong>{r.customer_name}</strong>{r.rating_comment ? <span className="muted"> — “{r.rating_comment}”</span> : null}</span>
            </Link>
          ))}
        </section>
      </div>
    </>
  );
}
