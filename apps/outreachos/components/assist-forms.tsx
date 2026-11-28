"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addReplyAction, approveDraftAction, saveDraftAction, saveOfferAction, savePrepAction } from "@/app/actions.ts";


/** Edit → save (approval is removed) → approve (refused while anything is flagged) → copy. Never sent from here. */
export function DraftEditor({ jobId, kind, body, approved, warnings, title }: {
  jobId: string; kind: string; body: string; approved: boolean; warnings: string[]; title: string;
}) {
  const [saveState, save] = useActionState(saveDraftAction, undefined);
  const [approveState, approve] = useActionState(approveDraftAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" style={{ gap: 8 }} aria-label={title} role="group">
      <form action={save} className="stack" style={{ gap: 8 }} key={`${body}:${saveState?.error ?? ""}`}>
        <input type="hidden" name="jobId" value={jobId} />
        <input type="hidden" name="kind" value={kind} />
        <textarea className="textarea draft-text" name="body" rows={kind === "message" ? 4 : 14} defaultValue={saveState?.error ? saveState.values?.body : body} aria-label={`${title} text`} />
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <SubmitButton className="btn btn-sm" pending="Saving…">Save changes</SubmitButton>
          {saveState?.error && <span className="form-error">{saveState.error}</span>}
        </div>
      </form>
      {warnings.length > 0 ? (
        <div className="claims" role="alert">
          <strong><Icon name="shield" size={13} /> Check before approving</strong>
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      ) : <p className="faint claims-ok"><Icon name="check" size={12} /> Claims check passed: only skills and projects from your profile.</p>}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {approved ? (
          <span className="badge badge-ok"><Icon name="check" size={12} /> Approved by you</span>
        ) : (
          <form action={approve}>
            <input type="hidden" name="jobId" value={jobId} />
            <input type="hidden" name="kind" value={kind} />
            <SubmitButton className="btn btn-primary btn-sm" pending="Checking…">Approve</SubmitButton>
          </form>
        )}
        <button type="button" className="btn btn-sm" disabled={!approved}
          title={approved ? "Copy to send yourself" : "Approve it first"}
          onClick={() => navigator.clipboard?.writeText(body).then(() => setCopied(true)).catch(() => setCopied(false))}>
          <Icon name="file" size={14} /> {copied ? "Copied" : "Copy"}
        </button>
        {approveState?.error && <span className="form-error">{approveState.error}</span>}
      </div>
    </div>
  );
}

export function ReplyForm({ jobId }: { jobId: string }) {
  const [state, action] = useActionState(addReplyAction, undefined);
  const rk = useResetKey(state);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={state?.ok ? `ok${rk}` : state?.error ?? "f"} aria-label="Paste a reply">
      <input type="hidden" name="jobId" value={jobId} />
      <textarea className="textarea" name="body" rows={5} required maxLength={10000} defaultValue={state?.values?.body}
        placeholder="Paste the email or message you received…" aria-label="Reply text" />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div><SubmitButton className="btn btn-primary btn-sm" pending="Sorting…">Sort this reply</SubmitButton></div>
      <p className="faint" style={{ fontSize: 12 }}>OutreachOS does not read your inbox. Paste only what you want to keep here.</p>
    </form>
  );
}

export function PrepForm({ jobId, notes }: { jobId: string; notes: string }) {
  const [state, action] = useActionState(savePrepAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="jobId" value={jobId} />
      <label className="field"><span className="label">Your practice notes</span>
        <textarea className="textarea" name="notes" rows={8} defaultValue={notes} maxLength={20000}
          placeholder="Short answers, numbers you can prove, questions to ask them…" /></label>
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-sm" pending="Saving…">Save notes</SubmitButton>
        {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved</span>}
      </div>
    </form>
  );
}

type O = { amount: number | null; currency: string; period: string; contract: string; hours: string; leave_days: number | null; benefits: string; deadline: string | null; notes: string } | null;

export function OfferForm({ jobId, offer }: { jobId: string; offer: O }) {
  const [state, action] = useActionState(saveOfferAction, undefined);
  const v = state?.error ? state.values ?? {} : {
    amount: offer?.amount?.toString() ?? "", currency: offer?.currency ?? "USD", period: offer?.period ?? "year", contract: offer?.contract ?? "unknown",
    hours: offer?.hours ?? "", leave_days: offer?.leave_days?.toString() ?? "", benefits: offer?.benefits ?? "", deadline: offer?.deadline ?? "", notes: offer?.notes ?? "",
  };
  return (
    <form action={action} className="stack" key={state?.error ? `e:${state.error}` : JSON.stringify(offer)} aria-label="Offer details">
      <input type="hidden" name="jobId" value={jobId} />
      <div className="grid cols-3">
        <label className="field"><span className="label">Pay</span><input className="input" name="amount" inputMode="decimal" defaultValue={v.amount} placeholder="e.g. 4500" /></label>
        <label className="field"><span className="label">Currency</span><input className="input" name="currency" maxLength={3} defaultValue={v.currency} style={{ textTransform: "uppercase" }} /></label>
        <label className="field"><span className="label">Per</span>
          <select className="select" name="period" defaultValue={v.period} aria-label="Per"><option value="year">Year</option><option value="month">Month</option><option value="hour">Hour</option></select></label>
        <label className="field"><span className="label">Contract</span>
          <select className="select" name="contract" defaultValue={v.contract} aria-label="Contract"><option value="unknown">Not stated</option><option value="employee">Employee</option><option value="contractor">Contractor</option></select></label>
        <label className="field"><span className="label">Paid leave (days a year)</span><input className="input" name="leave_days" inputMode="numeric" defaultValue={v.leave_days} /></label>
        <label className="field"><span className="label">Answer by</span><input className="input" type="date" name="deadline" defaultValue={v.deadline} /></label>
      </div>
      <label className="field"><span className="label">Working hours / overlap</span><input className="input" name="hours" maxLength={200} defaultValue={v.hours} placeholder="e.g. 9am–5pm EST" /></label>
      <label className="field"><span className="label">Benefits</span><input className="input" name="benefits" maxLength={1000} defaultValue={v.benefits} placeholder="e.g. laptop, learning budget" /></label>
      <label className="field"><span className="label">Notes</span><textarea className="textarea" name="notes" rows={2} maxLength={2000} defaultValue={v.notes} /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save offer</SubmitButton>
        {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved</span>}
      </div>
    </form>
  );
}
