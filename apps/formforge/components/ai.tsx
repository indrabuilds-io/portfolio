"use client";

import { useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { summarizeAction } from "@/app/actions.ts";
import type { Summary } from "@/lib/summary.ts";

/** "Summarize answers": themes with counts and an example for one written question. */
export function SummaryPanel({ formId, fieldId, label }: { formId: string; fieldId: string; label: string }) {
  const [r, setR] = useState<Summary | { error: string } | null>(null);
  const [busy, start] = useTransition();
  const run = () => start(async () => setR(await summarizeAction(formId, fieldId).catch(() => ({ error: "Could not summarize. Please try again." }))));

  if (!r) {
    return (
      <button type="button" className="btn btn-sm ai-btn" onClick={run} disabled={busy} aria-label={`Summarize answers to ${label}`}>
        <Icon name="sparkles" size={14} /> {busy ? "Reading answers…" : "Summarize answers"}
      </button>
    );
  }
  if ("error" in r) return <p className="form-error">{r.error}</p>;
  const top = Math.max(1, ...r.themes.map((t) => t.count));
  return (
    <div className="ai-sum stack" role="status" aria-label={`Summary of ${label}`}>
      <div className="row between" style={{ gap: 8 }}>
        <span className="row faint" style={{ gap: 6 }}><Icon name="sparkles" size={13} /> Summary of {r.answers} answers</span>
        <span className={`badge ${r.source === "ai" ? "badge-accent" : ""}`}>{r.source === "ai" ? (r.cached ? "Claude · saved" : "Claude") : "Built-in"}</span>
      </div>
      <p className="ai-sum-text">{r.summary}</p>
      {r.themes.map((t) => (
        <div key={t.theme} className="theme">
          <div className="opt-row">
            <span className="opt-name"><strong>{t.theme}</strong></span>
            <span className="meter"><span className="best" style={{ width: `${(t.count / top) * 100}%` }} /></span>
            <span className="num">{t.count}</span>
          </div>
          <q className="theme-ex">{t.example}</q>
        </div>
      ))}
      {r.note && <p className="faint" style={{ fontSize: 12 }}>{r.note}</p>}
      <AiRating feature="answer_summary" refId={`f-${formId}-${fieldId}`} source={r.source} action={rateAiAction} label="Was this summary useful?" />
    </div>
  );
}
