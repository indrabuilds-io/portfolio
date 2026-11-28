import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { DueChip, ReminderList } from "@/components/pipeline.tsx";
import { ReminderForm } from "@/components/pipeline-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listReminders, pipeline, workspaceFunnel } from "@/lib/pipeline-data.ts";
import { STAGE_LABEL, type Stage } from "@/lib/pipeline.ts";
import { appliedToday, dailyLimit, rates } from "@/lib/g15.ts";

export const metadata = { title: "Pipeline" };

const COLUMNS: { key: string; title: string; stages: Stage[] }[] = [
  { key: "saved", title: "Saved", stages: ["saved"] },
  { key: "applied", title: "Applied", stages: ["applied"] },
  { key: "interview", title: "Interviewing", stages: ["interview"] },
  { key: "offer", title: "Offer", stages: ["offer"] },
  { key: "closed", title: "Closed", stages: ["rejected", "withdrawn"] },
];

export default async function Pipeline() {
  const s = await auth.requireSession();
  const [board, reminders, f] = await Promise.all([pipeline(s.workspaceId), listReminders(s.workspaceId, { open: true }), workspaceFunnel(s.workspaceId)]);
  const inAWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const stats: [string, string, string][] = [
    ["Applied", String(f.applied), "applications sent"],
    ["Interviews", String(f.interview), f.replyRate === null ? "no applications yet" : `${f.replyRate}% of applications`],
    ["Offers", String(f.offer), f.offerRate === null ? "no interviews yet" : `${f.offerRate}% of interviews`],
    ["Follow-ups", String(reminders.length), "open reminders"],
  ];
  const [rr, todayCount, limit] = await Promise.all([rates(s.workspaceId), appliedToday(s.workspaceId), dailyLimit(s.workspaceId)]);
  return (
    <>
      <PageHead title="Pipeline" sub="Every application from saved to offer, with the next thing to do." />
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {stats.map(([l, v, h]) => (
          <div key={l} className="card stat"><div className="stat-label">{l}</div><div className="stat-value">{v}</div><div className="faint" style={{ fontSize: 12.5 }}>{h}</div></div>
        ))}
      </div>
      <section className="card card-pad stack" aria-label="Response rates" style={{ gap: 10, marginBottom: 16 }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Response rates</h2>
          <span className="faint" style={{ fontSize: 13 }}>{rr.total.replied} of {rr.total.sent} applications got an answer · today {todayCount} of {limit} applied</span>
        </div>
        <div className="grid cols-2">
          {([["By source", rr.bySource], ["By work type", rr.byType]] as const).map(([title, rows]) => (
            <table key={title} className="table" aria-label={`Response rate ${title.toLowerCase()}`}>
              <thead><tr><th>{title}</th><th>Sent</th><th>Answered</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.key}><td>{r.key}</td><td>{r.sent}</td><td>{r.pct === null ? <span className="faint">{r.replied} · too few to judge</span> : `${r.pct}% (${r.replied})`}</td></tr>)}</tbody>
            </table>
          ))}
        </div>
        <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Answered = a reply you logged, or the job reached interview or offer. Percentages start at 3 applications.</p>
      </section>
      <div className="pipe-layout">
        <section className="card card-pad stack follow" aria-label="Follow-ups">
          <h2 style={{ fontSize: 16 }}>Follow-ups</h2>
          <ReminderList items={reminders} showJob />
          <ReminderForm defaultDue={inAWeek} />
          <p className="faint" style={{ fontSize: 12 }}>Reminders are for you. OutreachOS never sends a message to an employer.</p>
        </section>
        <div className="pipe" aria-label="Pipeline board">
          {COLUMNS.map((c) => {
            const jobs = c.stages.flatMap((st) => board[st]);
            return (
              <section key={c.key} className="pipe-col" aria-label={`Stage ${c.title}`}>
                <h2 className="pipe-head">{c.title} <span className="faint">{jobs.length}</span></h2>
                {jobs.length === 0 && <p className="faint pipe-empty">Nothing here</p>}
                {jobs.map((j) => (
                  <Link key={j.id} href={`/app/jobs/${j.id}`} className="card pipe-card">
                    <strong>{j.title}</strong>
                    <span className="faint">{j.company}{c.key === "closed" ? ` · ${STAGE_LABEL[j.status]}` : ""}</span>
                    {(j.next_due || j.contacts > 0) && (
                      <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        {j.next_due && <DueChip due={j.next_due} />}
                        {j.contacts > 0 && <span className="faint" style={{ fontSize: 12 }}>{j.contacts} contact{j.contacts === 1 ? "" : "s"}</span>}
                      </span>
                    )}
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
