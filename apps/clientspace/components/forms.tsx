"use client";

import { useRouter } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import {
  agencyCommentAction,
  createApprovalAction,
  createClientAction,
  decideAction,
  newVersionAction,
  type UploadResult,
} from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv,.docx,.xlsx,.pptx,.zip";
const MAX = 4 * 1024 * 1024;

/** Drop zone used by the agency and by the client portal. */
export function Upload({ action, fields, label = "Drop files here to share" }: {
  action: (fd: FormData) => Promise<UploadResult>;
  fields: Record<string, string>;
  label?: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<UploadResult | null>(null);
  const id = `upload-${Object.values(fields).join("-").slice(0, 40)}`;

  function send(list: FileList | File[]) {
    const files = [...list];
    if (!files.length) return;
    const tooBig = files.filter((f) => f.size > MAX).map((f) => `${f.name}: files can be up to 4 MB.`);
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    files.filter((f) => f.size <= MAX).forEach((f) => fd.append("files", f));
    start(async () => {
      const r = fd.has("files") ? await uploadOrError(action, fd) : { ok: 0, errors: [] };
      setMsg({ ok: r.ok, errors: [...tooBig, ...r.errors] });
      if (input.current) input.current.value = "";
      router.refresh();
    });
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="dropzone" data-over={over}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}>
        <span className="empty-icon" style={{ width: 42, height: 42 }}><Icon name="upload" size={20} /></span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{busy ? "Uploading…" : label}</div>
          <div className="faint">PDF, images, Office files, ZIP · up to 4 MB each</div>
        </div>
        <input ref={input} id={id} type="file" multiple accept={ACCEPT} className="sr-only"
          onChange={(e) => e.target.files && send(e.target.files)} />
        <label htmlFor={id} className="btn btn-primary"><Icon name="plus" /> Choose files</label>
      </div>
      {msg && (msg.ok > 0 || msg.errors.length > 0) && (
        <div role="status" className="stack" style={{ gap: 6 }}>
          {msg.ok > 0 && <p className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={13} /> {msg.ok} file{msg.ok > 1 ? "s" : ""} uploaded</p>}
          {msg.errors.map((e) => <p key={e} className="form-error">{e}</p>)}
        </div>
      )}
    </div>
  );
}

async function uploadOrError(action: (fd: FormData) => Promise<UploadResult>, fd: FormData): Promise<UploadResult> {
  try {
    return await action(fd);
  } catch {
    return { ok: 0, errors: ["Upload failed. Please try again."] };
  }
}

const COLORS = ["#0f766e", "#2563eb", "#c2410c", "#7c3aed", "#db2777", "#15803d"];

export function NewClientForm() {
  const [state, action] = useActionState(createClientAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">Company</span>
        <input className="input" name="company" required maxLength={80} defaultValue={v.company} autoFocus /></label>
      <label className="field"><span className="label">Contact person</span>
        <input className="input" name="contact" required maxLength={80} defaultValue={v.contact} /></label>
      <label className="field"><span className="label">Contact email</span>
        <input className="input" name="email" type="email" required defaultValue={v.email} /></label>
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
      <SubmitButton pending="Creating…">Create client space</SubmitButton>
    </form>
  );
}

export function NewApprovalForm({ clientId, files, projectId }: { clientId: string; files: { id: string; name: string }[]; projectId?: string | null }) {
  const [state, action] = useActionState(createApprovalAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      <input type="hidden" name="clientId" value={clientId} />{projectId && <input type="hidden" name="projectId" value={projectId} />}
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">What needs approval?</span>
        <input className="input" name="title" required maxLength={140} defaultValue={v.title} placeholder="e.g. About page design" /></label>
      <label className="field"><span className="label">Note for the client</span>
        <textarea className="textarea" name="description" rows={3} defaultValue={v.description} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Attach a shared file</span>
          <select className="select" name="fileId" defaultValue="">
            <option value="">No file / upload below</option>
            {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></label>
        <label className="field"><span className="label">Answer needed by</span>
          <input className="input" type="date" name="due" defaultValue={v.due} /></label>
      </div>
      <label className="field"><span className="label">…or upload a new file</span>
        <input className="input" type="file" name="files" accept={ACCEPT} style={{ paddingTop: 8 }} /></label>
      <SubmitButton pending="Sending…"><Icon name="arrowRight" size={16} /> Send for approval</SubmitButton>
    </form>
  );
}

export function NewVersionForm({ clientId, approvalId }: { clientId: string; approvalId: string }) {
  const [state, action] = useActionState(newVersionAction, undefined);
  return (
    <form action={action} className="stack" key={errKey(state)}>
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="approvalId" value={approvalId} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">New file (optional)</span>
        <input className="input" type="file" name="files" accept={ACCEPT} style={{ paddingTop: 8 }} /></label>
      <label className="field"><span className="label">What changed?</span>
        <textarea className="textarea" name="note" rows={2} defaultValue={state?.values?.note} placeholder="Bigger prices, opening hours added at the top." /></label>
      <SubmitButton pending="Sending…">Send new version</SubmitButton>
    </form>
  );
}

export function AgencyCommentForm({ approvalId }: { approvalId: string }) {
  const [state, action] = useActionState(agencyCommentAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={errKey(state)}>
      <input type="hidden" name="approvalId" value={approvalId} />
      <textarea className="textarea" name="body" rows={2} required placeholder="Reply to the client…" aria-label="Comment"
        defaultValue={state?.error ? state.values?.body : ""} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div><SubmitButton className="btn btn-sm btn-primary" pending="Posting…">Post comment</SubmitButton></div>
    </form>
  );
}

/** Client-side: approve or ask for changes. */
export function DecideForm({ token, approvalId, contactName }: { token: string; approvalId: string; contactName: string }) {
  const [state, action] = useActionState(decideAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack decide" key={errKey(state)}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="approvalId" value={approvalId} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Your name</span>
          <input className="input" name="person" defaultValue={v.name ?? contactName} maxLength={80} /></label>
        <label className="field"><span className="label">Comment (needed for changes)</span>
          <input className="input" name="comment" defaultValue={v.comment} maxLength={4000} placeholder="Optional when approving" /></label>
      </div>
      <DecideButtons />
    </form>
  );
}

function DecideButtons() {
  const { pending } = useFormStatus();
  return (
    <div className="row" style={{ flexWrap: "wrap" }}>
      <button type="submit" name="decision" value="approve" className="btn btn-primary btn-ok" disabled={pending}>
        <Icon name="check" size={16} /> Approve
      </button>
      <button type="submit" name="decision" value="changes" className="btn" disabled={pending}>
        <Icon name="chat" size={16} /> Request changes
      </button>
      {pending && <span className="faint">Saving…</span>}
    </div>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 8 }}>
      <input className="input mono" readOnly value={url} aria-label="Client portal link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn" onClick={async () => {
        await navigator.clipboard?.writeText(url).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
        <Icon name={copied ? "check" : "external"} size={15} /> {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
