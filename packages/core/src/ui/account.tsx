"use client";

import { useActionState } from "react";
import { Icon } from "./icons.tsx";
import { SubmitButton } from "./client.tsx";

type State = { error?: string } | undefined;

/** "Delete my account": typed confirmation, server-checked again. */
export function DeleteAccountForm({ action, demo }: { action: (s: State, fd: FormData) => Promise<State>; demo: boolean }) {
  const [state, act] = useActionState(action, undefined);
  if (demo) return <p className="faint" style={{ margin: 0 }}>This is a demo workspace: it resets on its own after 24 hours, so there is nothing to delete.</p>;
  return (
    <form action={act} className="stack" style={{ gap: 8 }} aria-label="Delete account">
      <label className="field"><span className="label">Type DELETE to confirm</span>
        <input className="input" name="confirm" autoComplete="off" aria-label="Type DELETE to confirm" style={{ maxWidth: 260 }} /></label>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div><SubmitButton className="btn btn-danger" pending="Deleting…"><Icon name="trash" size={15} /> Delete my account</SubmitButton></div>
    </form>
  );
}
