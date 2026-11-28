"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addContactAction, addReminderAction, moveStageAction } from "@/app/actions.ts";

const LABEL: Record<string, string> = { saved: "Saved", applied: "Applied", interview: "Interviewing", offer: "Offer", rejected: "Not selected", withdrawn: "Withdrawn" };

export function StageForm({ id, stage }: { id: string; stage: string }) {
  const [state, action] = useActionState(moveStageAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={stage} aria-label="Move this application">
      <input type="hidden" name="id" value={id} />
      <div className="row" style={{ gap: 6 }}>
        <select className="select" name="stage" defaultValue={stage} aria-label="Stage">
          {Object.entries(LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Move</SubmitButton>
      </div>
      <input className="input" name="note" maxLength={500} placeholder="Note (optional), e.g. Applied with the DocuDesk demo" aria-label="Stage note" />
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok stage-msg" role="status"><Icon name="check" size={12} /> {state.message}</p>}
    </form>
  );
}

export function ReminderForm({ jobId, defaultDue }: { jobId?: string; defaultDue: string }) {
  const [state, action] = useActionState(addReminderAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const rk = useResetKey(state);
  return (
    <form action={action} className="reminder-form" key={state?.error ? `e:${state.error}` : `ok:${rk}`}>
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      <input className="input" name="text" required maxLength={300} placeholder="Add a reminder…" aria-label="New reminder" defaultValue={v.text} />
      <input className="input" type="date" name="due" required defaultValue={v.due || defaultDue} aria-label="Reminder date" />
      <SubmitButton className="btn btn-sm" pending="Adding…">Add</SubmitButton>
      {state?.error && <p className="form-error" style={{ gridColumn: "1 / -1" }}>{state.error}</p>}
    </form>
  );
}

export function ContactForm({ jobId, compact }: { jobId?: string; compact?: boolean }) {
  const [state, action] = useActionState(addContactAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const rk = useResetKey(state);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={state?.error ? `e:${state.error}` : `ok:${rk}`} aria-label="Add a contact">
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      <div className={compact ? "stack" : "grid cols-2"} style={{ gap: 8 }}>
        <input className="input" name="name" required maxLength={80} placeholder="Name" aria-label="Contact name" defaultValue={v.name} />
        <input className="input" name="role" maxLength={80} placeholder="Role, e.g. Recruiter" aria-label="Contact role" defaultValue={v.role} />
        {!jobId && <input className="input" name="company" maxLength={120} placeholder="Company" aria-label="Contact company" defaultValue={v.company} />}
        <input className="input" name="email" type="email" maxLength={160} placeholder="Email (optional)" aria-label="Contact email" defaultValue={v.email} />
        <input className="input" name="link" type="url" maxLength={300} placeholder="Profile link (optional)" aria-label="Contact link" defaultValue={v.link} />
      </div>
      <input className="input" name="notes" maxLength={1000} placeholder="Notes" aria-label="Contact notes" defaultValue={v.notes} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div><SubmitButton className="btn btn-sm" pending="Saving…"><Icon name="plus" size={14} /> Add contact</SubmitButton></div>
    </form>
  );
}
