"use client";

import { useActionState, useEffect, useState } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { reminderAction } from "@/app/actions.ts";

/** The drafted reminder: edit it, send it from your own email, then record it. Nothing is emailed by the app. */
export function ReminderForm({ id, step, label, subject, body, email, ai }: {
  id: string; step: string; label: string; subject: string; body: string; email: string | null; ai: boolean;
}) {
  const [state, action, busy] = useActionState(reminderAction, undefined);
  const [subj, setSubj] = useState(subject);
  const [text, setText] = useState(body);
  useEffect(() => {
    if (state?.values?.note) { setSubj(state.values.subject ?? ""); setText(state.values.body ?? ""); }
  }, [state]);
  const mailto = `mailto:${email ?? ""}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(text)}`;
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label={`Reminder: ${label}`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="step" value={step} />
      <label className="field"><span className="label">Subject</span>
        <input className="input" name="subject" value={subj} onChange={(e) => setSubj(e.target.value)} maxLength={200} /></label>
      <label className="field"><span className="label">Message</span>
        <textarea className="textarea" name="body" value={text} onChange={(e) => setText(e.target.value)} rows={9} maxLength={5000} /></label>
      {state?.values?.note && <p className="badge badge-info" role="status" style={{ justifySelf: "start" }}>{state.values.note}</p>}
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <AiRating key={state?.values?.note ? "ai" : "built-in"} feature="reminder_draft" refId={`${id}-${step}`} source={state?.values?.note ? "ai" : "built-in"} action={rateAiAction} label="Is this draft useful?" />
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <a href={mailto} className="btn btn-sm"><Icon name="mail" size={14} /> Open in email app</a>
        <button className="btn btn-sm btn-primary" name="intent" value="sent" disabled={busy}><Icon name="check" size={14} /> I sent it</button>
        <button className="btn btn-sm btn-ghost" name="intent" value="skip" disabled={busy}>Skip</button>
      </div>
      {ai && (
        <div className="row" style={{ gap: 6 }}>
          <select className="select" name="tone" aria-label="Tone" defaultValue="warmer" style={{ height: 32, width: "auto" }}>
            <option value="warmer">Warmer</option><option value="firmer">Firmer</option><option value="shorter">Shorter</option>
          </select>
          <button className="btn btn-sm" name="intent" value="rewrite" disabled={busy}><Icon name="bolt" size={14} /> Rewrite with Claude</button>
        </div>
      )}
      <p className="faint" style={{ fontSize: 12, margin: 0 }}>InvoiceFlow never emails your clients by itself. Send it yourself, then press “I sent it” so the tracker knows.</p>
    </form>
  );
}
