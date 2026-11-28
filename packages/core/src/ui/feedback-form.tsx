"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { Icon } from "./icons.tsx";

export type FeedbackState = { error?: string; ok?: boolean } | undefined;

/**
 * Feedback to the developer (G2b). The screen the person came from is sent as its shape only (/app/doc/:id),
 * so they can say "this page" without the app storing which record it was.
 * Submitted with onSubmit + startTransition: a plain form action makes React 19 reset the form after every answer,
 * which wiped the message and the chosen kind when the server returned an error. It now resets only after a send.
 */
export function FeedbackForm({ action, demo }: { action: (s: FeedbackState, fd: FormData) => Promise<FeedbackState>; demo: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  // Clear the form only after a successful send (an error keeps what was typed).
  const [sent, setSent] = useState(0);
  useEffect(() => {
    if (state?.ok) setSent((n) => n + 1);
  }, [state]);
  const [from, setFrom] = useState("");
  useEffect(() => {
    try {
      const r = document.referrer ? new URL(document.referrer) : null;
      if (r && r.origin === location.origin && r.pathname !== location.pathname) setFrom(r.pathname);
    } catch {
      // no referrer
    }
  }, []);
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }} className="stack" style={{ gap: 12 }} aria-label="Send feedback" key={sent}>
      <fieldset className="fb-kinds">
        <legend className="label">What is it about?</legend>
        <label><input type="radio" name="kind" value="problem" defaultChecked /> A problem</label>
        <label><input type="radio" name="kind" value="idea" /> An idea</label>
        <label><input type="radio" name="kind" value="praise" /> Something I liked</label>
      </fieldset>
      <label className="field">
        <span className="label">Your message</span>
        <textarea className="textarea" name="message" rows={4} maxLength={2000} required minLength={5}
          placeholder="What were you trying to do, and what happened?" />
      </label>
      <input type="hidden" name="page" value={from} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="form-ok" role="status"><Icon name="check" size={15} /> Thank you — your feedback was sent to the developer.</p>}
      <div><button className="btn btn-primary" disabled={pending} aria-busy={pending}><Icon name="chat" size={15} /> {pending ? "Sending…" : "Send feedback"}</button></div>
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
        {demo
          ? "Sent without your name or workspace (this is a demo). Please do not include passwords or private data."
          : "Saved with your account so you can see it below, download it with your data, and it is deleted with your account. Please do not include passwords."}
        {from ? ` The screen you came from is noted as its type only (${from.split("/").slice(0, 3).join("/")}…).` : ""}
      </p>
    </form>
  );
}
