"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { createCycleAction, createGoalAction, createRuleAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;

/** Keeps typed values when the server refuses, clears the form after a save (no React 19 auto-reset surprises). */
function useKeepingForm(action: (s: St, fd: FormData) => Promise<St>) {
  const [state, run, pending] = useActionState(action, undefined);
  const [n, setN] = useState(0);
  useEffect(() => { if (state?.ok) setN((x) => x + 1); }, [state]);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => run(fd));
  };
  return { state, pending, key: n, onSubmit, v: state?.error ? state.values ?? {} : {} };
}

export function GoalForm({ projectId }: { projectId: string }) {
  const f = useKeepingForm(createGoalAction);
  return (
    <form key={f.key} onSubmit={f.onSubmit} className="card card-pad stack add-col-pop" aria-label="New goal">
      <input type="hidden" name="projectId" value={projectId} />
      <input className="input" name="goalTitle" placeholder="e.g. Launch the new pricing page" aria-label="Goal title" required maxLength={120} defaultValue={f.v.title} />
      <input className="input" type="date" name="target" aria-label="Goal target date" defaultValue={f.v.target} />
      {f.state?.error && <p className="form-error" role="alert">{f.state.error}</p>}
      <button className="btn btn-primary btn-sm" disabled={f.pending}>Add goal</button>
    </form>
  );
}

export function CycleForm({ projectId }: { projectId: string }) {
  const f = useKeepingForm(createCycleAction);
  return (
    <form key={f.key} onSubmit={f.onSubmit} className="card card-pad stack add-col-pop" aria-label="New cycle">
      <input type="hidden" name="projectId" value={projectId} />
      <input className="input" name="cycleName" placeholder="e.g. Sprint 12" aria-label="Cycle name" required maxLength={60} defaultValue={f.v.name} />
      <label className="field"><span className="label">Starts</span><input className="input" type="date" name="starts" aria-label="Cycle starts" required defaultValue={f.v.starts} /></label>
      <label className="field"><span className="label">Ends</span><input className="input" type="date" name="ends" aria-label="Cycle ends" required defaultValue={f.v.ends} /></label>
      {f.state?.error && <p className="form-error" role="alert">{f.state.error}</p>}
      <button className="btn btn-primary btn-sm" disabled={f.pending}>Add cycle</button>
    </form>
  );
}

/** "When a task moves to [column], [assign it to / set priority to / add the label] [value]". */
export function RuleForm({ projectId, columns, people, priorities }: {
  projectId: string; columns: { id: string; name: string }[]; people: { id: string; name: string }[]; priorities: readonly string[];
}) {
  const f = useKeepingForm(createRuleAction);
  const [action, setAction] = useState(f.v.action || "label");
  return (
    <form key={f.key} onSubmit={f.onSubmit} className="stack rule-form" style={{ gap: 8 }} aria-label="New rule">
      <input type="hidden" name="projectId" value={projectId} />
      <label className="field"><span className="label">When a task moves to</span>
        <select className="select" name="column" aria-label="Rule column" defaultValue={f.v.column}>{columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field"><span className="label">Then</span>
        <select className="select" name="action" aria-label="Rule action" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="label">add the label</option><option value="assign">assign it to</option><option value="priority">set priority to</option>
        </select></label>
      {action === "assign" ? (
        <select className="select" name="value" aria-label="Rule value" defaultValue={f.v.value}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      ) : action === "priority" ? (
        <select className="select" name="value" aria-label="Rule value" defaultValue={f.v.value}>{priorities.map((p) => <option key={p} value={p}>{p}</option>)}</select>
      ) : (
        <input className="input" name="value" aria-label="Rule value" placeholder="e.g. shipped" maxLength={24} required defaultValue={f.v.value} />
      )}
      {f.state?.error && <p className="form-error" role="alert">{f.state.error}</p>}
      <button className="btn btn-primary btn-sm" disabled={f.pending}>Add rule</button>
    </form>
  );
}
