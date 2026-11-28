"use client";

import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { addDependencyAction, createMilestoneAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}` : `ok:${s?.ok ? Math.random() : 0}`);

export function AddDependencyForm({ taskId, options }: { taskId: string; options: { id: string; title: string; group: string }[] }) {
  const [state, action] = useActionState(addDependencyAction, undefined);
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <form action={action} className="stack" style={{ gap: 6 }} key={errKey(state)}>
      <input type="hidden" name="taskId" value={taskId} />
      <div className="row" style={{ gap: 6 }}>
        <select className="select" name="blockedBy" required defaultValue="" aria-label="Blocked by task">
          <option value="" disabled>Blocked by…</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </optgroup>
          ))}
        </select>
        <SubmitButton className="btn btn-sm" pending="Adding…">Add blocker</SubmitButton>
      </div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
    </form>
  );
}

export function MilestoneForm({ projectId }: { projectId: string }) {
  const [state, action] = useActionState(createMilestoneAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="card card-pad stack add-col-pop" key={errKey(state)}>
      <input type="hidden" name="projectId" value={projectId} />
      <input className="input" name="milestoneName" placeholder="e.g. Beta launch" aria-label="Milestone name" required maxLength={80} defaultValue={v.name} />
      <input className="input" type="date" name="due" aria-label="Milestone due date" defaultValue={v.due} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <SubmitButton className="btn btn-primary btn-sm">Add milestone</SubmitButton>
    </form>
  );
}
