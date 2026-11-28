"use client";

import { startTransition, useActionState, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { deliverySettingsAction } from "@/app/actions.ts";
import { RETENTION_DAYS, RETENTION_LABEL } from "@/lib/delivery.ts";
import { CopyLink } from "./forms.tsx";

/**
 * Sends the form without React 19's automatic form reset (which puts a <select> back to its first option).
 * The clicked button is passed along, so its name/value (e.g. intent=test) arrives too.
 */
const submitWithout = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(fd));
};

function Msg({ s }: { s: { error?: string; message?: string } | undefined }) {
  if (s?.error) return <p className="form-error" role="alert">{s.error}</p>;
  if (s?.message) return <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {s.message}</p>;
  return null;
}

export function WebhookSettings({ formId, url, secret }: { formId: string; url: string; secret: string }) {
  const [state, action] = useActionState(deliverySettingsAction, undefined);
  const [value, setValue] = useState(url); // controlled, so React 19's reset after an action keeps what was typed
  return (
    <form onSubmit={submitWithout(action)} className="stack" style={{ gap: 10 }} aria-label="Webhook">
      <input type="hidden" name="formId" value={formId} />
      <label className="field"><span className="label">Send each new answer to (https address)</span>
        <input className="input mono" name="url" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://example.com/hooks/forms" aria-label="Webhook address" /></label>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button className="btn btn-sm btn-primary" name="intent" value="webhook">Save address</button>
        {url && <button className="btn btn-sm" name="intent" value="test">Send a test</button>}
        {url && <button className="btn btn-sm btn-ghost" name="intent" value="secret">Make a new secret</button>}
      </div>
      <Msg s={state} />
      {url && secret && (
        <>
          <span className="label">Signing secret</span>
          <CopyLink value={secret} label="Signing secret" />
          <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>
            Each request has the headers X-FormForge-Timestamp and X-FormForge-Signature = sha256=HMAC-SHA256(secret, “timestamp.body”).
            Check the signature, and ignore requests older than 5 minutes.
          </p>
        </>
      )}
    </form>
  );
}

export function NotifySettings({ formId, emails }: { formId: string; emails: string[] }) {
  const [state, action] = useActionState(deliverySettingsAction, undefined);
  const [value, setValue] = useState(emails.join(", "));
  return (
    <form onSubmit={submitWithout(action)} className="stack" style={{ gap: 10 }} aria-label="Email notifications">
      <input type="hidden" name="formId" value={formId} />
      <input type="hidden" name="intent" value="notify" />
      <label className="field"><span className="label">Email these people about each new answer</span>
        <input className="input" name="emails" value={value} onChange={(e) => setValue(e.target.value)} placeholder="you@company.com, team@company.com" aria-label="Notification emails" /></label>
      <div><button className="btn btn-sm btn-primary">Save</button></div>
      <Msg s={state} />
    </form>
  );
}

export function RetentionSettings({ formId, days }: { formId: string; days: number }) {
  const [state, action] = useActionState(deliverySettingsAction, undefined);
  const [value, setValue] = useState(String(days));
  return (
    <form onSubmit={submitWithout(action)} className="stack" style={{ gap: 10 }} aria-label="Data retention">
      <input type="hidden" name="formId" value={formId} />
      <input type="hidden" name="intent" value="retention" />
      <label className="field"><span className="label">Keep answers</span>
        <select className="select" name="days" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Keep answers">
          {RETENTION_DAYS.map((d) => <option key={d} value={d}>{RETENTION_LABEL[d]}</option>)}
        </select></label>
      <div><button className="btn btn-sm btn-primary">Save</button></div>
      <Msg s={state} />
    </form>
  );
}
