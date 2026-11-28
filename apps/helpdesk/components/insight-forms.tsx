"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { insightsWithClaudeAction, rateTicketAction } from "@/app/actions.ts";

export function ClaudeInsightsButton({ number, label }: { number: number; label: string }) {
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const router = useRouter();
  return (
    <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <button type="button" className="btn btn-sm ai-btn" disabled={busy}
        onClick={() => start(async () => {
          const r = await insightsWithClaudeAction(number).catch(() => ({ error: "Could not reach Claude. Please try again." }));
          setErr("error" in r ? r.error : "");
          router.refresh();
        })}>
        <Icon name="sparkles" size={14} /> {busy ? "Asking Claude…" : label}
      </button>
      {err && <span className="form-error" style={{ fontSize: 12.5 }}>{err}</span>}
    </span>
  );
}

const FACES = ["Very bad", "Bad", "OK", "Good", "Great"];

/** Shown to the customer once their request is solved. */
export function RatingForm({ token }: { token: string }) {
  const [state, action] = useActionState(rateTicketAction, undefined);
  const [pick, setPick] = useState(Number(state?.values?.rating) || 0);
  if (state?.ok) return (
    <div className="card card-pad row" style={{ gap: 10 }} role="status">
      <span className="badge badge-ok"><Icon name="check" size={13} /> Thank you</span>
      <span>Your rating helps the team improve.</span>
    </div>
  );
  return (
    <form action={action} className="card card-pad stack rate-card">
      <input type="hidden" name="token" value={token} />
      <h2 style={{ fontSize: 17 }}>How did we do?</h2>
      <div className="rate-row" role="radiogroup" aria-label="Rating">
        {FACES.map((f, i) => (
          <label key={f} className="rate-opt" data-on={pick >= i + 1 || undefined}>
            <input type="radio" name="rating" value={i + 1} checked={pick === i + 1} onChange={() => setPick(i + 1)} aria-label={`${i + 1} out of 5 – ${f}`} />
            <Icon name="star" size={22} />
            <span>{f}</span>
          </label>
        ))}
      </div>
      <label className="field"><span className="label">Anything we could do better? (optional)</span>
        <textarea className="textarea" name="comment" rows={2} maxLength={1000} defaultValue={state?.values?.comment} /></label>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div><SubmitButton pending="Sending…">Send rating</SubmitButton></div>
    </form>
  );
}
