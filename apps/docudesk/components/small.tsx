"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { createFolderAction, favoriteAction, newVersionAction, updateDocAction } from "@/app/actions.ts";
import { useFormStatus } from "react-dom";
import { splitMarks } from "@/lib/marks.ts";

export function Snippet({ text }: { text: string }) {
  return (
    <p className="snippet">
      {splitMarks(text).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </p>
  );
}

/** Star / unstar a document for yourself. Shows the new state right away. */
export function Star({ id, on, title }: { id: string; on: boolean; title: string }) {
  const [shown, setShown] = useState(on);
  const [busy, start] = useTransition();
  function toggle() {
    const next = !shown;
    setShown(next);
    start(async () => {
      const r = await favoriteAction(id, next).catch(() => ({ error: "failed" }));
      if ("error" in r) setShown(!next); // put it back if the save failed
    });
  }
  return (
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <button type="button" onClick={toggle} disabled={busy} className={`star-btn ${shown ? "on" : ""}`} aria-pressed={shown}
        aria-label={shown ? `Remove ${title} from favorites` : `Add ${title} to favorites`}>
        <Icon name="star" size={17} />
      </button>
    </div>
  );
}

/** A submit button that asks first. Used for actions that cannot be undone. */
export function ConfirmButton({ label, confirm, aria, small }: { label: string; confirm: string; aria?: string; small?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={`btn btn-danger ${small ? "btn-sm" : ""}`} disabled={pending} aria-label={aria ?? label}
      onClick={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>
      <Icon name="trash" size={14} /> {pending ? "Deleting…" : label}
    </button>
  );
}

/** Upload a new version of a document, with a short note on what changed. */
export function NewVersion({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(newVersionAction, undefined);
  if (!open) {
    return (
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}><Icon name="upload" size={14} /> Upload new version</button>
        {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> New version saved</span>}
      </div>
    );
  }
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={state?.error ?? "v"}>
      <input type="hidden" name="id" value={id} />
      <label className="field"><span className="label">New file</span>
        <input className="input" type="file" name="file" accept=".pdf,.docx,.txt,.md,.csv" required style={{ paddingTop: 8 }} /></label>
      <label className="field"><span className="label">What changed? (optional)</span>
        <input className="input" name="note" maxLength={200} defaultValue={state?.values?.note} placeholder="e.g. Hotel limits raised" /></label>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Uploading…">Save version</SubmitButton>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> New version saved</span>}
    </form>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 6 }}>
      <input className="input mono" readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} style={{ height: 34, fontSize: 12 }} />
      <button type="button" className="btn btn-sm" onClick={async () => {
        await navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

export function NewFolder() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(createFolderAction, undefined);
  if (!open)
    return (
      <button type="button" className="folder-link" onClick={() => setOpen(true)} style={{ border: 0, background: "none", cursor: "pointer", font: "inherit" }}>
        <span className="row" style={{ gap: 8 }}><Icon name="plus" size={16} /> New folder</span>
      </button>
    );
  return (
    <form action={action} className="stack" style={{ gap: 6, padding: "4px 4px" }} key={state?.values?.folderName ?? ""}>
      <input className="input" name="folderName" placeholder="Folder name" aria-label="Folder name" autoFocus required maxLength={60} defaultValue={state?.values?.folderName} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 6 }}>
        <SubmitButton className="btn btn-primary btn-sm">Create</SubmitButton>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

export function EditDoc({
  doc,
  folders,
}: {
  doc: { id: string; title: string; folder_id: string | null; tags: string[]; meta: Record<string, string> };
  folders: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(updateDocAction, undefined);
  const saved = state !== undefined && !state.error;
  return (
    // key: remount with the saved values after the server re-renders.
    <form action={action} className="stack" key={`${doc.title}|${doc.folder_id}|${doc.tags.join(",")}|${JSON.stringify(doc.meta)}`}>
      <input type="hidden" name="id" value={doc.id} />
      <label className="field">
        <span className="label">Title</span>
        <input className="input" name="title" defaultValue={doc.title} required maxLength={120} />
      </label>
      <label className="field">
        <span className="label">Folder</span>
        <select className="select" name="folder" defaultValue={doc.folder_id ?? ""}>
          <option value="">No folder</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="label">Tags</span>
        <input className="input" name="tags" defaultValue={doc.tags.join(", ")} placeholder="policy, finance" />
      </label>
      <label className="field">
        <span className="label">Custom fields (one “Key: value” per line)</span>
        <textarea className="textarea" name="meta" rows={3} defaultValue={Object.entries(doc.meta ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n")}
          placeholder={"Owner: Finance team\nReview date: 2027-01-31"} />
      </label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row">
        <SubmitButton className="btn btn-primary" pending="Saving…">Save changes</SubmitButton>
        {saved && !state?.error && <span className="badge badge-ok"><Icon name="check" size={14} /> Saved</span>}
      </div>
    </form>
  );
}
