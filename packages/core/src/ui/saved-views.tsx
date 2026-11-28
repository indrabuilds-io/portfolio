"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { Icon } from "./icons.tsx";

export type ViewState = { ok?: boolean; error?: string; name?: string } | undefined;

/**
 * Saved filters above a list (G2f): chips that reopen a saved query, "×" to remove one, and "Save this view".
 * The query is read from the address bar when saving (no useSearchParams: it would stream the page).
 */
export function SavedViews({ path, current, views, save, remove }: {
  path: string; current: string; views: { id: number; name: string; query: string }[];
  save: (s: ViewState, fd: FormData) => Promise<ViewState>; remove: (fd: FormData) => Promise<void>;
}) {
  const [state, run, pending] = useActionState(save, undefined);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const active = views.find((v) => v.query === current);
  return (
    <div className="saved-views">
      <nav aria-label="Saved views" className="sv-chips">
        {views.length > 0 && <span className="faint sv-label"><Icon name="star" size={13} /> Saved views</span>}
        {views.map((v) => (
          <span key={v.id} className="sv-chip" aria-current={v === active ? "true" : undefined}>
            <Link href={`${path}${v.query}`}>{v.name}</Link>
            <form action={remove}>
              <input type="hidden" name="id" value={v.id} />
              <button className="sv-x" aria-label={`Remove saved view ${v.name}`} title="Remove">×</button>
            </form>
          </span>
        ))}
        {!active && current && !open && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}><Icon name="plus" size={13} /> Save this view</button>
        )}
      </nav>
      {open && (
        <form className="row sv-form" aria-label="Save this view" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          fd.set("path", path);
          fd.set("query", window.location.search);
          startTransition(() => run(fd));
          setOpen(false);
          setName("");
        }}>
          <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required
            placeholder="e.g. Urgent and mine" aria-label="View name" autoFocus style={{ maxWidth: 240, height: 34 }} />
          <button className="btn btn-primary btn-sm" disabled={pending}>Save</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      )}
      {state?.error && <p className="form-error" role="alert" style={{ margin: 0 }}>{state.error}</p>}
      {state?.ok && <p className="faint" role="status" style={{ margin: 0, fontSize: 13 }}>Saved “{state.name}”.</p>}
    </div>
  );
}
