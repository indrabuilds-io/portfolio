"use client";

import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import {
  addCheckAction,
  commentAction,
  createProjectAction,
  deleteCheckAction,
  moveTaskAction,
  toggleCheckAction,
  updateTaskAction,
} from "@/app/actions.ts";

type St = { error?: string; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");

export function TaskDetailsForm({ task, members, milestones = [], goals = [], cycles = [] }: {
  task: { id: string; title: string; description: string; assignee_id: string | null; due_date: string | null; priority: string; labels: string[]; milestone_id?: string | null; repeat?: string; goal_id?: string | null; cycle_id?: string | null };
  goals?: { id: string; title: string }[];
  cycles?: { id: string; name: string }[];
  members: { id: string; name: string }[];
  milestones?: { id: string; name: string }[];
}) {
  return (
    // key: show fresh values after the server saves.
    <form action={updateTaskAction} className="stack" key={JSON.stringify(task)}>
      <input type="hidden" name="taskId" value={task.id} />
      <label className="field">
        <span className="label">Title</span>
        <input className="input" name="title" defaultValue={task.title} required maxLength={200} />
      </label>
      <label className="field">
        <span className="label">Description</span>
        <textarea className="textarea" name="description" defaultValue={task.description} rows={4} placeholder="Add details…" />
      </label>
      <div className="grid cols-2">
        <label className="field">
          <span className="label">Assignee</span>
          <select className="select" name="assignee" defaultValue={task.assignee_id ?? ""}>
            <option value="">Nobody</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Due date</span>
          <input className="input" type="date" name="due" defaultValue={task.due_date ?? ""} />
        </label>
        <label className="field">
          <span className="label">Priority</span>
          <select className="select" name="priority" defaultValue={task.priority}>
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select>
        </label>
        <label className="field">
          <span className="label">Labels</span>
          <input className="input" name="labels" defaultValue={task.labels.join(", ")} placeholder="design, bug" />
        </label>
        <label className="field">
          <span className="label">Repeat</span>
          <select className="select" name="repeat" defaultValue={task.repeat ?? "none"}>
            <option value="none">Does not repeat</option>
            <option value="daily">Every day</option>
            <option value="weekdays">Every weekday</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
          </select>
        </label>
        {milestones.length > 0 && (
          <label className="field">
            <span className="label">Milestone</span>
            <select className="select" name="milestone" defaultValue={task.milestone_id ?? ""}>
              <option value="">None</option>
              {milestones.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        )}
        {goals.length > 0 && (
          <label className="field">
            <span className="label">Goal</span>
            <select className="select" name="goal" defaultValue={task.goal_id ?? ""} aria-label="Goal">
              <option value="">None</option>
              {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </label>
        )}
        {cycles.length > 0 && (
          <label className="field">
            <span className="label">Cycle</span>
            <select className="select" name="cycle" defaultValue={task.cycle_id ?? ""} aria-label="Cycle">
              <option value="">None</option>
              {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div><SubmitButton pending="Saving…">Save changes</SubmitButton></div>
    </form>
  );
}

export function StatusSelect({ taskId, columnId, columns }: { taskId: string; columnId: string; columns: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <select className="select" aria-label="Column" value={columnId} disabled={busy} style={{ width: "auto" }}
      onChange={(e) => {
        const to = e.target.value;
        start(async () => {
          await moveTaskAction(taskId, to, null);
          router.refresh();
        });
      }}>
      {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

export function CheckItem({ id, text, done }: { id: string; text: string; done: boolean }) {
  return (
    <li className="check-item">
      <form action={toggleCheckAction}>
        <input type="hidden" name="checkId" value={id} />
        <button className={`checkbox ${done ? "on" : ""}`} role="checkbox" aria-checked={done} aria-label={text}>
          {done && <Icon name="check" size={13} />}
        </button>
      </form>
      <span className={done ? "struck" : ""}>{text}</span>
      <form action={deleteCheckAction} style={{ marginLeft: "auto" }}>
        <input type="hidden" name="checkId" value={id} />
        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove “${text}”`}><Icon name="x" size={13} /></button>
      </form>
    </li>
  );
}

export function AddCheck({ taskId }: { taskId: string }) {
  return (
    <form action={addCheckAction} className="row" style={{ gap: 6 }}>
      <input type="hidden" name="taskId" value={taskId} />
      <input className="input" name="text" placeholder="Add a checklist item" aria-label="New checklist item" maxLength={200} required />
      <button className="btn btn-sm" style={{ height: 40 }}>Add</button>
    </form>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const [state, action] = useActionState(commentAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={errKey(state)}>
      <input type="hidden" name="taskId" value={taskId} />
      <textarea className="textarea" name="body" rows={2} required placeholder="Write a comment… Type @name to notify a teammate" aria-label="Comment"
        defaultValue={state?.error ? state.values?.body : ""} />
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && Number(state.values?.mentioned) > 0 && (
        <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}>
          <Icon name="bell" size={12} /> Notified {state.values!.mentioned} {state.values!.mentioned === "1" ? "person" : "people"}
        </p>
      )}
      <div><SubmitButton className="btn btn-sm btn-primary" pending="Posting…">Comment</SubmitButton></div>
    </form>
  );
}

const COLORS = ["#7c5cff", "#ec4899", "#14b8a6", "#f59e0b", "#3b82f6", "#22c55e"];

export function NewProjectForm({ onCancel, templates = [] }: { onCancel?: () => void; templates?: { key: string; name: string; tasks: number; mine: boolean }[] }) {
  const [state, action] = useActionState(createProjectAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">Project name</span>
        <input className="input" name="projectName" required maxLength={80} defaultValue={v.projectName} autoFocus /></label>
      <label className="field"><span className="label">Short description</span>
        <input className="input" name="description" maxLength={300} defaultValue={v.description} /></label>
      {templates.length > 0 && (
        <label className="field"><span className="label">Start from</span>
          <select className="select" name="template" defaultValue={v.template ?? ""}>
            <option value="">Blank project</option>
            <optgroup label="Templates">
              {templates.filter((t) => !t.mine).map((t) => <option key={t.key} value={t.key}>{t.name} · {t.tasks} tasks</option>)}
            </optgroup>
            {templates.some((t) => t.mine) && (
              <optgroup label="Your templates">
                {templates.filter((t) => t.mine).map((t) => <option key={t.key} value={t.key}>{t.name} · {t.tasks} tasks</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Colour</legend>
        <div className="row" style={{ gap: 8 }}>
          {COLORS.map((c, i) => (
            <label key={c} className="swatch" style={{ background: c }}>
              <input type="radio" name="color" value={c} defaultChecked={i === 0} aria-label={`Colour ${i + 1}`} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <SubmitButton pending="Creating…">Create project</SubmitButton>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
