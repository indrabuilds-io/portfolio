"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { responseAssignAction, responseMoveAction, responseTagsAction, routeAddAction } from "@/app/actions.ts";
import { OP_LABEL, opsFor, type Field, type Op } from "@/lib/fields.ts";
import { MOVE_LABEL, type RMove } from "@/lib/g14b-rules.ts";

type St = { error?: string; message?: string } | undefined;
const Msg = ({ s }: { s: St }) => (s?.error ? <p className="form-error" role="alert">{s.error}</p>
  : s?.message ? <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {s.message}</p> : null);

/** Pipeline buttons for one response. A note is kept in the history (and required to reject). */
export function MoveButtons({ id, moves }: { id: string; moves: RMove[] }) {
  const [state, action] = useActionState(responseMoveAction, undefined);
  const [note, setNote] = useState(""); // controlled, so React's reset after an action keeps it on errors
  if (!moves.length) return null;
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label="Status">
      <input type="hidden" name="id" value={id} />
      <input className="input" name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note (needed to reject)" aria-label="Decision note" />
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {moves.map((m) => (
          <button key={m} name="move" value={m} className={`btn btn-sm ${m === "approve" ? "btn-primary" : m === "reject" ? "btn-danger" : ""}`}>{MOVE_LABEL[m]}</button>
        ))}
      </div>
      <Msg s={state} />
    </form>
  );
}

export function AssignForm({ id, assigneeId, team }: { id: string; assigneeId: string | null; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(responseAssignAction, undefined);
  const [value, setValue] = useState(assigneeId ?? "");
  return (
    <form action={action} className="row" style={{ gap: 6 }} aria-label="Assign">
      <input type="hidden" name="id" value={id} />
      <select className="select" name="assignee" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Assigned to" style={{ width: "auto" }}>
        <option value="">Nobody</option>
        {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <SubmitButton className="btn btn-sm" pending="Saving…">Assign</SubmitButton>
      <Msg s={state} />
    </form>
  );
}

export function TagsForm({ id, tags }: { id: string; tags: string[] }) {
  const [state, action] = useActionState(responseTagsAction, undefined);
  const [value, setValue] = useState(tags.join(", "));
  return (
    <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Tags">
      <input type="hidden" name="id" value={id} />
      <input className="input" name="tags" value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} placeholder="vip, follow-up" aria-label="Response tags" style={{ flex: 1, minWidth: 180 }} />
      <SubmitButton className="btn btn-sm" pending="Saving…">Save tags</SubmitButton>
      <Msg s={state} />
    </form>
  );
}

/** "When <question> <condition> <value> → assign / tag / ask for approval". */
export function RouteForm({ formId, fields, team }: { formId: string; fields: Field[]; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(routeAddAction, undefined);
  const usable = fields.filter((f) => f.type !== "page" && opsFor(f.type).length);
  const [fieldId, setFieldId] = useState(usable[0]?.id ?? "");
  const src = usable.find((f) => f.id === fieldId);
  const ops = src ? opsFor(src.type) : [];
  const [op, setOp] = useState<Op | "">(ops[0] ?? "");
  const opts = src?.type === "yesno" ? ["Yes", "No"] : src?.options ?? [];
  const needsValue = op !== "answered" && op !== "empty" && op !== "";
  if (!usable.length) return <p className="faint">Add questions to the form first.</p>;
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label="New routing rule">
      <input type="hidden" name="formId" value={formId} />
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <span className="faint">When</span>
        <select className="select" name="field" value={fieldId} aria-label="Rule question" style={{ width: "auto", maxWidth: 260 }}
          onChange={(e) => { setFieldId(e.target.value); const s = usable.find((f) => f.id === e.target.value); setOp(s ? opsFor(s.type)[0] ?? "" : ""); }}>
          {usable.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <select className="select" name="op" value={op} onChange={(e) => setOp(e.target.value as Op)} aria-label="Rule condition" style={{ width: "auto" }}>
          {ops.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
        </select>
        {needsValue && (opts.length && op !== "gte" && op !== "lte"
          ? <select className="select" name="value" aria-label="Rule value" style={{ width: "auto" }}>{opts.map((o) => <option key={o}>{o}</option>)}</select>
          : <input className="input" name="value" inputMode="decimal" aria-label="Rule value" style={{ width: 110 }} />)}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <span className="faint">then</span>
        <select className="select" name="assignTo" defaultValue="" aria-label="Rule assigns to" style={{ width: "auto" }}>
          <option value="">assign to nobody</option>
          {team.map((m) => <option key={m.id} value={m.id}>assign to {m.name}</option>)}
        </select>
        <input className="input" name="tag" maxLength={24} placeholder="add tag" aria-label="Rule tag" style={{ width: 130 }} />
        <label className="row" style={{ gap: 4 }}><input type="checkbox" name="approval" aria-label="Rule asks for approval" /> ask for approval</label>
      </div>
      <div><SubmitButton className="btn btn-sm btn-primary" pending="Adding…">Add rule</SubmitButton></div>
      <Msg s={state} />
    </form>
  );
}
