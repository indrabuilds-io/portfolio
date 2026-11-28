"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { aiReportCheckAction, askReporterAction } from "@/app/actions.ts";
import type { Gap } from "@/lib/report-check.ts";

/** Summary + what is missing to reproduce the bug. Built-in always; Claude on request when a key is set. */
export function ReportCheck({ bugId, summary, gaps, score, reporterEmail, title, ai, rating = 0 }: {
  bugId: string; summary: string; gaps: Gap[]; score: { have: number; of: number }; reporterEmail: string; title: string; ai: boolean; rating?: number;
}) {
  const [state, action] = useActionState(askReporterAction, undefined);
  const [aiResult, setAi] = useState<{ summary: string; questions: string[]; error?: string; source?: "ai" } | null>(null);
  const [busy, start] = useTransition();
  const extra = aiResult?.source === "ai" ? aiResult.questions : [];
  const asks = [...gaps.map((g) => g.ask), ...extra];
  const mailto = `mailto:${reporterEmail}?subject=${encodeURIComponent(`About your report: ${title}`)}&body=${encodeURIComponent(
    `Hi,\n\nThank you for the report. To help us reproduce it, could you tell us:\n${asks.map((a) => `- ${a}`).join("\n")}\n\nThank you!`)}`;
  return (
    <section className="card card-pad stack report-check" aria-label="Report check" style={{ gap: 10 }}>
      <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
        <h2 className="h-sec row" style={{ gap: 6, margin: 0 }}><Icon name="sparkles" size={14} /> Report check</h2>
        <span className={`badge ${score.have === score.of ? "badge-ok" : score.have >= 3 ? "badge-warn" : "badge-bad"}`}>{score.have} of {score.of} needed details</span>
      </div>
      <p className="rc-summary" aria-label="Summary">{aiResult?.source === "ai" ? aiResult.summary : summary}</p>
      {aiResult?.source === "ai" && <p className="faint ai-note">Summary and extra questions by Claude, from the report only.</p>}
      {aiResult?.error && <p className="faint ai-note">{aiResult.error}</p>}
      <AiRating key={aiResult?.source ?? "built-in"} feature="report_check" refId={`b-${bugId}`} source={aiResult?.source === "ai" ? "ai" : "built-in"} initial={rating} action={rateAiAction} label="Is this check useful?" />
      {gaps.length === 0 && extra.length === 0 ? (
        <p className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> Everything needed to reproduce it is here.</p>
      ) : (
        <ul className="gaps" aria-label="Missing details">
          {gaps.map((g) => <li key={g.key}><strong>{g.problem}.</strong> <span className="faint">Ask: {g.ask}</span></li>)}
          {extra.map((q) => <li key={q}><strong>Claude suggests asking:</strong> <span className="faint">{q}</span></li>)}
        </ul>
      )}
      {(gaps.length > 0 || extra.length > 0) && (
        <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <input type="hidden" name="bugId" value={bugId} />
          {extra.map((q) => <input key={q} type="hidden" name="extra" value={q} />)}
          <SubmitButton className="btn btn-sm" pending="Posting…"><Icon name="chat" size={14} /> Ask in a comment</SubmitButton>
          {reporterEmail && <a className="btn btn-sm" href={mailto}><Icon name="mail" size={14} /> Email the reporter</a>}
          {state?.message && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> {state.message}</span>}
          {state?.error && <span className="form-error">{state.error}</span>}
        </form>
      )}
      {ai && (
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} style={{ justifySelf: "start" }}
          onClick={() => start(async () => setAi(await aiReportCheckAction(bugId).catch(() => ({ summary, questions: [], error: "Could not reach Claude." }))))}>
          <Icon name="sparkles" size={14} /> {busy ? "Thinking…" : "Check with Claude"}
        </button>
      )}
    </section>
  );
}
