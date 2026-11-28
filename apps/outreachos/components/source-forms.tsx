"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addSourceAction, importFeedAction, setTermsAction } from "@/app/actions.ts";

export function AddSourceForm() {
  const [state, action] = useActionState(addSourceAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const [checked, setChecked] = useState(v.terms_checked === "on");
  const rk = useResetKey(state);
  return (
    <form action={action} className="stack" key={state?.error ? `e:${state.error}` : `ok:${rk}`} aria-label="Add a source">
      <label className="field"><span className="label">Name</span><input className="input" name="name" required maxLength={80} defaultValue={v.name} placeholder="e.g. Quillstack careers page" /></label>
      <label className="field"><span className="label">Link</span><input className="input" name="url" type="url" defaultValue={v.url} placeholder="https://…" /></label>
      <label className="field"><span className="label">Type</span>
        <select className="select" name="kind" defaultValue={v.kind || "career_page"} aria-label="Type">
          <option value="career_page">Company careers page</option><option value="job_board">Job board</option>
          <option value="referral">Referral / network</option><option value="other">Other</option>
        </select></label>
      <label className="row" style={{ gap: 8, fontSize: 14, alignItems: "flex-start" }}>
        <input type="checkbox" name="terms_checked" checked={checked} onChange={(e) => setChecked(e.target.checked)} style={{ marginTop: 3 }} />
        <span>I read this source&apos;s terms and they allow me to keep and import its listings for my own job search</span>
      </label>
      {checked && (
        <label className="field"><span className="label">What the terms allow</span>
          <input className="input" name="terms_note" maxLength={500} defaultValue={v.terms_note} placeholder="e.g. RSS feed offered for personal use; no automated scraping" /></label>
      )}
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div><SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Add source</SubmitButton></div>
    </form>
  );
}

export function TermsForm({ id, checked, note }: { id: string; checked: boolean; note: string }) {
  const [state, action] = useActionState(setTermsAction, undefined);
  const [open, setOpen] = useState(false);
  if (!open || state?.ok)
    return <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>{checked ? "Update terms check" : "I checked the terms"}</button>;
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label="Terms check">
      <input type="hidden" name="id" value={id} />
      <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="radio" name="checked" value="yes" defaultChecked required /> Terms allow it</label>
      <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="radio" name="checked" value="no" /> Not allowed / not sure</label>
      <input className="input" name="terms_note" maxLength={500} defaultValue={state?.values?.terms_note ?? note} placeholder="What the terms allow" aria-label="What the terms allow" />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save</SubmitButton>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

export function FeedImportForm({ sources }: { sources: { id: string; name: string }[] }) {
  const [state, action] = useActionState(importFeedAction, undefined);
  const rk = useResetKey(state);
  if (!sources.length)
    return (
      <div className="card card-pad stack" style={{ maxWidth: 720 }}>
        <p style={{ margin: 0 }}>No source has its terms checked yet. Feed files can only come from a source whose terms you have read.</p>
        <div><Link href="/app/sources" className="btn btn-primary btn-sm">Go to Sources</Link></div>
      </div>
    );
  return (
    <form action={action} className="card card-pad stack" style={{ maxWidth: 720 }} key={state?.error ?? `ok:${rk}`}>
      <label className="field"><span className="label">Source</span>
        <select className="select" name="sourceId" required aria-label="Source" defaultValue={sources[0]!.id}>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      <label className="field"><span className="label">Feed file (RSS or Atom)</span>
        <input className="input" type="file" name="file" accept=".xml,.rss,.atom,application/rss+xml,application/atom+xml,text/xml" required style={{ paddingTop: 8 }} aria-label="Feed file" /></label>
      <p className="faint" style={{ fontSize: 13 }}>Save the feed file from the source yourself, then upload it here. OutreachOS never fetches job sites.</p>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.message}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton pending="Importing…"><Icon name="upload" size={16} /> Import feed</SubmitButton>
        {state?.ok && <Link href="/app" className="btn">See jobs</Link>}
      </div>
    </form>
  );
}
