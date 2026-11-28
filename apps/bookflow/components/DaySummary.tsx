"use client";

import { useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { daySummaryWithClaudeAction } from "@/app/actions.ts";

export function DaySummary({ builtIn, canUseAi, suggestions, day, rating = 0 }: { builtIn: string; canUseAi: boolean; suggestions: { kind: string; text: string }[]; day: string; rating?: number }) {
  const [text, setText] = useState(builtIn);
  const [ai, setAi] = useState(false);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="grid day-grid" style={{ marginBottom: 16 }}>
      <section className="card card-pad stack" aria-label="Today" style={{ gap: 8 }}>
        <div className="row between" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 15 }} className="row"><Icon name="sparkles" size={14} /> Today</h2>
          <span className="row" style={{ gap: 8 }}>
            <span className={`badge ${ai ? "badge-accent" : ""}`}>{ai ? "Claude" : "Built-in"}</span>
            {canUseAi && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(async () => {
              const r = await daySummaryWithClaudeAction().catch(() => ({ error: "Could not reach Claude." }));
              if ("error" in r) setErr(r.error ?? ""); else { setText(r.text); setAi(true); setErr(""); }
            })}>{busy ? "Writing…" : "Ask Claude"}</button>}
          </span>
        </div>
        <p style={{ margin: 0, lineHeight: 1.6 }}>{text}</p>
        {err && <p className="form-error" style={{ fontSize: 12.5 }}>{err}</p>}
        <AiRating key={String(ai)} feature="day_summary" refId={`d-${day}`} source={ai ? "ai" : "built-in"} initial={rating} action={rateAiAction} label="Was this summary useful?" />
      </section>
      <section className="card card-pad stack" aria-label="Suggestions" style={{ gap: 8 }}>
        <h2 style={{ fontSize: 15 }}>Suggestions</h2>
        {suggestions.length === 0 ? <p className="faint" style={{ margin: 0 }}>Your hours fit your bookings well right now.</p> : (
          <ul className="sugg">{suggestions.map((s) => <li key={s.text} className={`sugg-${s.kind}`}>{s.text}</li>)}</ul>
        )}
        <p className="faint" style={{ fontSize: 12, margin: 0 }}>Based on the last 4 weeks and the next 2, per person and weekday.</p>
      </section>
    </div>
  );
}
