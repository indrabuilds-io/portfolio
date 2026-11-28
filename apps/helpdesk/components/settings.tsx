"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { saveSlaAction, saveTemplateAction, setRuleAction, type SettingsState } from "@/app/actions.ts";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/insight-rules.ts";

const PRI = [["urgent", "Urgent"], ["high", "High"], ["normal", "Normal"], ["low", "Low"]] as const;

/** Submit without React 19's automatic form reset, so a refused save keeps what was typed. */
const submitKeeping = (run: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => run(fd));
};

function Status({ state }: { state: SettingsState }) {
  if (state?.error) return <p className="form-error" role="alert">{state.error}</p>;
  if (state?.message) return <p className="form-ok" role="status"><Icon name="check" size={15} /> {state.message}</p>;
  return null;
}

/** First-reply targets per priority (hours). */
export function SlaForm({ hours, canEdit }: { hours: Record<string, number>; canEdit: boolean }) {
  const [state, run, pending] = useActionState(saveSlaAction, undefined);
  return (
    <form className="stack" style={{ gap: 12 }} aria-label="Reply-time targets" onSubmit={submitKeeping(run)}>
      <div className="sla-grid">
        {PRI.map(([k, label]) => (
          <label key={k} className="field"><span className="label">{label}</span>
            <span className="row" style={{ gap: 6 }}>
              <input className="input" type="number" name={k} min={1} max={336} required defaultValue={hours[k]} disabled={!canEdit}
                aria-label={`${label} target in hours`} style={{ width: 90 }} /> hours
            </span>
          </label>
        ))}
      </div>
      <Status state={state} />
      {canEdit && <div><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save targets"}</button></div>}
    </form>
  );
}

/** One select per category: new tickets of that category go to this person (unless someone was chosen by hand). */
export function RuleRow({ category, value, agents, canEdit }: { category: string; value: string; agents: { id: string; name: string }[]; canEdit: boolean }) {
  return (
    <form action={setRuleAction} className="rule-row">
      <input type="hidden" name="category" value={category} />
      <span>{CATEGORY_LABEL[category as keyof typeof CATEGORY_LABEL]}</span>
      <select key={value} className="select" name="assignee" defaultValue={value} disabled={!canEdit} aria-label={`Assign ${CATEGORY_LABEL[category as keyof typeof CATEGORY_LABEL]} tickets to`}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        <option value="">Nobody (stays unassigned)</option>
        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </form>
  );
}

/** Add a ticket template (name, subject, message, priority, category). Clears after a save. */
export function TemplateForm() {
  const [state, run, pending] = useActionState(saveTemplateAction, undefined);
  const [n, setN] = useState(0);
  useEffect(() => { if (state?.ok) setN((x) => x + 1); }, [state]);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form key={n} className="stack" style={{ gap: 10 }} aria-label="New template" onSubmit={submitKeeping(run)}>
      <div className="grid cols-2">
        <label className="field"><span className="label">Template name</span><input className="input" name="name" required maxLength={60} defaultValue={v.name} placeholder="e.g. Refund request" /></label>
        <label className="field"><span className="label">Subject</span><input className="input" name="subject" required maxLength={160} defaultValue={v.subject} /></label>
      </div>
      <label className="field"><span className="label">Message</span><textarea className="textarea" name="body" required rows={4} maxLength={5000} defaultValue={v.body} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Priority</span>
          <select className="select" name="priority" defaultValue={v.priority || "normal"} aria-label="Template priority">
            {PRI.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select></label>
        <label className="field"><span className="label">Category</span>
          <select className="select" name="category" defaultValue={v.category || ""} aria-label="Template category">
            <option value="">Read it from the text</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select></label>
      </div>
      <Status state={state} />
      <div><button className="btn btn-primary btn-sm" disabled={pending}><Icon name="plus" size={14} /> {pending ? "Saving…" : "Add template"}</button></div>
    </form>
  );
}
