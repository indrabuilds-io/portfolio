import { Icon } from "@p10/core/ui/icons.tsx";
import { deleteReplyAction, generateDraftAction, quickMoveAction, quickReminderAction } from "@/app/actions.ts";
import { REPLY_LABEL, classifyReply, interviewQuestions, offerQuestions, yearly, type ReplyKind } from "@/lib/assist.ts";
import type { Draft, Reply } from "@/lib/assist-data.ts";
import type { Job } from "@/lib/data.ts";
import type { Match } from "@/lib/match.ts";
import { STAGE_LABEL, isStage } from "@/lib/pipeline.ts";
import { DraftEditor, OfferForm, PrepForm, ReplyForm } from "./assist-forms.tsx";
import { OUTCOMES, ROUND_KINDS, type Round } from "@/lib/assist-data.ts";
import { Practice, RoundForm } from "./g15-forms.tsx";
import { deleteRoundAction, roundOutcomeAction } from "@/app/actions.ts";
import { timezoneOverlap } from "@/lib/eligibility.ts";

const DRAFTS = [["cover_letter", "Cover letter"], ["message", "Short message to a recruiter"], ["resume", "Resume summary for this job"]] as const;

export function ApplyTab({ job, drafts }: { job: Job; drafts: Draft[] }) {
  return (
    <section className="card card-pad stack" aria-label="Drafts">
      <div>
        <h2 style={{ fontSize: 18 }}>Drafts</h2>
        <p className="faint" style={{ fontSize: 13 }}>Written only from your profile and this job's match. You edit, approve, copy and send them yourself. Nothing is sent from OutreachOS.</p>
      </div>
      {DRAFTS.map(([kind, title]) => {
        const d = drafts.find((x) => x.kind === kind);
        return (
          <div key={kind} className="draft-block">
            <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ fontSize: 15 }}>{title}</h3>
              <form action={generateDraftAction}>
                <input type="hidden" name="jobId" value={job.id} />
                <input type="hidden" name="kind" value={kind} />
                <button className="btn btn-sm ai-btn"><Icon name="sparkles" size={14} /> {d ? "Write again" : "Write draft"}</button>
              </form>
            </div>
            {d ? <DraftEditor jobId={job.id} kind={kind} body={d.body} approved={!!d.approved_at} warnings={d.warnings} title={title} />
              : <p className="faint" style={{ fontSize: 13 }}>No draft yet.</p>}
          </div>
        );
      })}
    </section>
  );
}

const KIND_CLS: Record<ReplyKind, string> = { interview: "badge-ok", offer: "badge-ok", rejection: "badge-bad", info_request: "badge-warn", auto_reply: "", other: "" };

export function RepliesTab({ job, replies, drafts = [] }: { job: Job; replies: Reply[]; drafts?: Draft[] }) {
  const reply = drafts.find((d) => d.kind === "reply");
  const today = new Date().toISOString().slice(0, 10);
  const add = (n: number) => new Date(Date.parse(today) + n * 86400_000).toISOString().slice(0, 10);
  return (
    <section className="card card-pad stack" aria-label="Replies">
      <h2 style={{ fontSize: 18 }}>Replies</h2>
      <ReplyForm jobId={job.id} />
      {replies.length > 0 && (
        <div className="draft-block" aria-label="Your answer">
          <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ fontSize: 15 }}>Your answer to their latest message</h3>
            <form action={generateDraftAction}>
              <input type="hidden" name="jobId" value={job.id} /><input type="hidden" name="kind" value="reply" />
              <button className="btn btn-sm ai-btn"><Icon name="sparkles" size={14} /> {reply ? "Write again" : "Write a reply"}</button>
            </form>
          </div>
          {reply ? <DraftEditor jobId={job.id} kind="reply" body={reply.body} approved={!!reply.approved_at} warnings={reply.warnings} title="Reply" />
            : <p className="faint" style={{ fontSize: 13 }}>Fill in anything in [brackets] before you approve it.</p>}
        </div>
      )}
      {replies.map((r) => {
        const c = classifyReply(r.body, job.company);
        return (
          <article key={r.id} className="reply" aria-label={`Reply: ${REPLY_LABEL[c.kind]}`}>
            <div className="row between" style={{ gap: 8 }}>
              <span className={`badge ${KIND_CLS[c.kind]}`}>{REPLY_LABEL[c.kind]}</span>
              <form action={deleteReplyAction}><input type="hidden" name="id" value={r.id} />
                <button className="btn btn-ghost btn-icon btn-sm" aria-label="Delete reply"><Icon name="x" size={12} /></button></form>
            </div>
            {c.evidence && <blockquote className="evidence">{c.evidence}</blockquote>}
            <p style={{ margin: 0, fontSize: 14 }}><strong>Next step:</strong> {c.next}</p>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {c.stage && isStage(c.stage) && c.stage !== job.status && (
                <form action={quickMoveAction}>
                  <input type="hidden" name="id" value={job.id} /><input type="hidden" name="stage" value={c.stage} />
                  <input type="hidden" name="note" value={`From a reply: ${REPLY_LABEL[c.kind].toLowerCase()}`} />
                  <button className="btn btn-sm">Move to {STAGE_LABEL[c.stage]}</button>
                </form>
              )}
              {c.reminder && (
                <form action={quickReminderAction}>
                  <input type="hidden" name="jobId" value={job.id} /><input type="hidden" name="text" value={c.reminder.text} />
                  <input type="hidden" name="due" value={add(c.reminder.days)} />
                  <button className="btn btn-sm"><Icon name="clock" size={13} /> Remind me: {c.reminder.text.toLowerCase()}</button>
                </form>
              )}
            </div>
            <details><summary className="faint" style={{ fontSize: 12.5, cursor: "pointer" }}>Full text</summary><p className="posting" style={{ fontSize: 13.5 }}>{r.body}</p></details>
          </article>
        );
      })}
    </section>
  );
}

export function PrepTab({ job, m, rounds = [], practice = [] }: {
  job: Job & { prep_notes?: string }; m: Match; rounds?: Round[];
  practice?: { question: string; seconds: number; limit_seconds: number; notes: string; created_at: Date }[];
}) {
  const qs = interviewQuestions(job, m);
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const groups = [...new Set(qs.map((q) => q.group))];
  return (
    <section className="card card-pad stack" aria-label="Interview prep">
      <h2 style={{ fontSize: 18 }}>Interview prep</h2>
      <p className="faint" style={{ fontSize: 13, marginTop: -6 }}>Questions built from this job's skills and the projects that prove them. Practise out loud; keep answers short and true.</p>
      {groups.map((g) => (
        <div key={g} className="stack" style={{ gap: 6 }}>
          <h3 style={{ fontSize: 14 }}>{g}</h3>
          <ol className="questions">{qs.filter((q) => q.group === g).map((q) => <li key={q.text}>{q.text}</li>)}</ol>
        </div>
      ))}
      <PrepForm jobId={job.id} notes={job.prep_notes ?? ""} />
      <div className="stack" style={{ gap: 8 }} aria-label="Interview rounds" role="region">
        <h3 style={{ fontSize: 15, margin: 0 }}>Interview rounds</h3>
        {rounds.length === 0 ? <p className="faint" style={{ margin: 0, fontSize: 13 }}>No rounds yet. Add each one as it is booked.</p> : (
          <ul className="rounds" aria-label="Rounds">
            {rounds.map((r) => (
              <li key={r.id}>
                <div style={{ minWidth: 0 }}><strong>{r.name}</strong> <span className="faint">· {ROUND_KINDS[r.kind]}{r.scheduled_on ? ` · ${r.scheduled_on}` : ""}</span></div>
                <form action={roundOutcomeAction} className="row" style={{ gap: 4 }}>
                  <input type="hidden" name="id" value={r.id} />
                  <select key={r.outcome} className="select" name="outcome" defaultValue={r.outcome} aria-label={`Outcome of ${r.name}`} style={{ height: 32, width: "auto" }}
                    data-autosubmit="1">
                    {Object.entries(OUTCOMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button className="btn btn-sm">Save</button>
                </form>
                <form action={deleteRoundAction}><input type="hidden" name="id" value={r.id} /><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete round ${r.name}`}><Icon name="x" size={12} /></button></form>
              </li>
            ))}
          </ul>
        )}
        <RoundForm jobId={job.id} />
      </div>
      <Practice jobId={job.id} questions={qs.map((q) => q.text)} />
      {practice.length > 0 && (
        <table className="table" aria-label="Practice log">
          <thead><tr><th>Question</th><th>Time</th><th>Notes</th></tr></thead>
          <tbody>{practice.map((p, i) => <tr key={i}><td>{p.question}</td><td className={p.seconds > p.limit_seconds ? "over" : ""}>{mmss(p.seconds)} / {mmss(p.limit_seconds)}</td><td className="faint">{p.notes}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

type OfferRow = Parameters<typeof offerQuestions>[0] & { notes: string };

export function OfferTab({ job, offer }: { job: Job; offer: OfferRow | null }) {
  const y = offer ? yearly(offer) : null;
  return (
    <section className="card card-pad stack" aria-label="Offer">
      <h2 style={{ fontSize: 18 }}>Offer</h2>
      <p className="faint" style={{ fontSize: 13, marginTop: -6 }}>Write down what they offered, then compare it with your other offers. You decide; OutreachOS never accepts anything for you.</p>
      <OfferForm jobId={job.id} offer={offer} />
      {offer && (
        <div className="stack" style={{ gap: 6 }}>
          {y !== null && (
            <p style={{ margin: 0 }}>
              Yearly: <strong>{new Intl.NumberFormat("en", { style: "currency", currency: offer.currency, maximumFractionDigits: 0 }).format(y)}</strong>
              {offer.period === "hour" && <span className="faint"> (estimate: 40 h × 52 weeks)</span>}
            </p>
          )}
          {(() => {
            const o = offer.hours ? timezoneOverlap(offer.hours) : null;
            return o ? (
              <p style={{ margin: 0 }} aria-label="Time-zone overlap">
                Their hours in your time: <strong>{o.local}</strong> — {o.inside} of {o.hours} hours fall in your 8am–11pm window{" "}
                <span className={`badge ${o.fits ? "badge-ok" : "badge-bad"}`}>{o.fits ? "Workable" : "Hard to sustain"}</span>
              </p>
            ) : <p className="faint" style={{ margin: 0, fontSize: 13 }} aria-label="Time-zone overlap">Write their working hours with a time zone (for example “9am–5pm EST”) to see how they fit your day.</p>;
          })()}
          <h3 style={{ fontSize: 14 }}>Ask before you answer</h3>
          <ul className="questions">{offerQuestions(offer).map((q) => <li key={q}>{q}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
