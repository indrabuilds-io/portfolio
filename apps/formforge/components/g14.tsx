"use client";

import { useActionState, useState, useTransition } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { accessAction, deleteGroupAction, unlockAction } from "@/app/actions.ts";
import { ACCESS, ACCESS_LABEL, type Access } from "@/lib/g14-rules.ts";
import type { Field } from "@/lib/fields.ts";

/** Public: asks for the form's password. */
export function UnlockForm({ token }: { token: string }) {
  const [state, action] = useActionState(unlockAction, undefined);
  return (
    <form action={action} className="stack" aria-label="Unlock this form">
      <input type="hidden" name="token" value={token} />
      <p className="muted" style={{ margin: 0 }}><Icon name="shield" size={14} /> This form is private. Enter the password you were given.</p>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <label className="field"><span className="label">Password</span>
        <input className="input" type="password" name="password" required maxLength={100} autoComplete="off" /></label>
      <div><SubmitButton pending="Checking…">Open the form</SubmitButton></div>
    </form>
  );
}

/** Team: who may answer this form. The password is never shown again; leave it empty to keep the current one. */
export function AccessSettings({ formId, access, hasPassword }: { formId: string; access: Access; hasPassword: boolean }) {
  const [state, action] = useActionState(accessAction, undefined);
  const [value, setValue] = useState<Access>(access);
  const [pending, start] = useTransition();
  return (
    <form className="stack" style={{ gap: 10 }} aria-label="Who can answer"
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(() => action(fd)); }}>
      <input type="hidden" name="formId" value={formId} />
      {ACCESS.map((a) => (
        <label key={a} className="row" style={{ gap: 8 }}>
          <input type="radio" name="access" value={a} checked={value === a} onChange={() => setValue(a)} /> {ACCESS_LABEL[a]}
        </label>
      ))}
      {value === "password" && (
        <label className="field"><span className="label">{hasPassword ? "New password (leave empty to keep the current one)" : "Password"}</span>
          <input className="input" type="password" name="password" minLength={6} maxLength={100} autoComplete="new-password" aria-label="Form password" /></label>
      )}
      {value === "members" && <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>People must be signed in to this workspace. Good for internal requests.</p>}
      <div><button className="btn btn-sm btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button></div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.message && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.message}</p>}
    </form>
  );
}

/** Builder: the saved groups, each inserted with one click (new question ids every time). */
export function GroupList({ groups, onInsert }: { groups: { id: string; name: string; fields: Field[] }[]; onInsert: (fields: Field[]) => void }) {
  const [gone, setGone] = useState<string[]>([]);
  const [, start] = useTransition();
  const shown = groups.filter((g) => !gone.includes(g.id));
  if (!shown.length) return <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>No saved groups yet. Tick questions above and save them as a group.</p>;
  return (
    <div className="stack" style={{ gap: 6 }} aria-label="Saved groups">
      {shown.map((g) => (
        <div key={g.id} className="row between" style={{ gap: 6 }}>
          <span><strong>{g.name}</strong> <span className="faint">· {g.fields.length} question{g.fields.length === 1 ? "" : "s"}</span></span>
          <span className="row" style={{ gap: 4 }}>
            <button type="button" className="btn btn-sm" onClick={() => onInsert(g.fields)} aria-label={`Insert group ${g.name}`}>Insert</button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete group ${g.name}`}
              onClick={() => start(async () => { await deleteGroupAction(g.id); setGone((x) => [...x, g.id]); })}><Icon name="trash" size={13} /></button>
          </span>
        </div>
      ))}
    </div>
  );
}
