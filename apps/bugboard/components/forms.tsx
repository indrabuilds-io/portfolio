"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { TechDetails, TemplatePicker, type Tpl } from "./g13.tsx";
import {
  attachAction,
  commentAction,
  createBugAction,
  createProjectAction,
  createReleaseAction,
  metaAction,
  moveAction,
  publicReportAction,
} from "@/app/actions.ts";
import { MOVE_LABEL, PRIORITIES, PRIORITY_LABEL, RESOLUTION_LABEL, type Move, type Status } from "@/lib/flow.ts";
import { SEVERITIES, SEVERITY_HELP, SEVERITY_LABEL } from "@/lib/meta.ts";
import { Annotator } from "./annotate.tsx";

type Rel = { id: string; project_id: string; version: string; released_on: string | null };

type St = { error?: string; ok?: boolean; message?: string; values?: Record<string, string> } | undefined;
/** New key after each answer from the server: the form remounts (clears after success, shows kept values after an error). */
function useFormKey(s: St) {
  return `f${useResetKey(s)}`;
}
const ACCEPT = ".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log,.json";
const MAX = 4 * 1024 * 1024;

/**
 * Screenshot picker: choose, drag in, or paste (Ctrl+V) a screenshot.
 * Picked files are copied into a real <input type="file" name="files"> so the form sends them.
 */
export function Screenshots({ max = 6, label = "Screenshots" }: { max?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  function add(list: File[]) {
    const tooBig = list.filter((f) => f.size > MAX);
    const ok = list.filter((f) => f.size <= MAX);
    setNote(tooBig.length ? `${tooBig.map((f) => f.name).join(", ")}: files can be up to 4 MB.` : "");
    setFiles((cur) => [...cur, ...ok].slice(0, max));
  }

  // Keep the real file input in sync, and make preview links for images.
  useEffect(() => {
    if (input.current) {
      const dt = new DataTransfer();
      files.forEach((f) => dt.items.add(f));
      input.current.files = dt.files;
    }
    const made = files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : ""));
    setUrls(made);
    return () => made.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);

  // Paste a screenshot anywhere on the page while this form is open.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!pasted.length) return;
      e.preventDefault();
      add(pasted.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-screenshot-${Date.now()}-${i + 1}.png`, { type: f.type })));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const id = `shots-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div ref={box} className="shots" data-over={over}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}>
        {files.length > 0 && (
          <ul className="shot-list">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="shot-item">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview before upload; next/image cannot load it */}
                {urls[i] ? <img src={urls[i]} alt="" /> : <span className="shot-file">{f.name.split(".").pop()?.toUpperCase()}</span>}
                <span className="shot-name">{f.name}</span>
                {urls[i] && (
                  <button type="button" className="btn btn-sm shot-annot" aria-label={`Mark up ${f.name}`} onClick={() => setEditing(i)}>
                    <Icon name="plus" size={12} /> Mark up
                  </button>
                )}
                <button type="button" className="shot-x" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          <label htmlFor={id} className="btn btn-sm"><Icon name="upload" size={15} /> Choose files</label>
          <span className="faint">or drag them here, or paste with <span className="kbd">Ctrl</span> + <span className="kbd">V</span> · up to {max}, 4 MB each</span>
        </div>
        <input id={id} type="file" multiple accept={ACCEPT} className="sr-only" aria-label={/^add /i.test(label) ? label : `Add ${label.toLowerCase()}`}
          onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <input ref={input} type="file" name="files" multiple hidden tabIndex={-1} aria-hidden="true" />
      </div>
      {note && <p className="form-error">{note}</p>}
      {editing !== null && files[editing] && (
        <Annotator file={files[editing]!} onClose={() => setEditing(null)}
          onSave={(f) => { setFiles((cur) => cur.map((x, j) => (j === editing ? f : x))); setEditing(null); }} />
      )}
    </div>
  );
}

type Opt = { id: string; name: string };

export function NewBugForm({ projects, team, projectId, releases, templates = [] }: { projects: (Opt & { key: string })[]; team: Opt[]; projectId: string; releases: Rel[]; templates?: (Tpl & { project_id: string | null })[] }) {
  const [state, action] = useActionState(createBugAction, undefined);
  const v = state?.values ?? {};
  const [project, setProject] = useState(v.projectId ?? projectId);
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const mine = templates.filter((t) => t.project_id === null || t.project_id === project);
  return (
    <form action={action} className="stack" key={useFormKey(state)}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-3">
        <label className="field"><span className="label">Project</span>
          <select className="select" name="projectId" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
          </select></label>
        <label className="field"><span className="label">Priority</span>
          <select className="select" name="priority" defaultValue={v.priority ?? "medium"} aria-label="Priority">
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select></label>
        <label className="field"><span className="label">Assignee</span>
          <select className="select" name="assigneeId" defaultValue={v.assigneeId ?? ""} aria-label="Assignee">
            <option value="">Nobody yet</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
      </div>
      <label className="field"><span className="label">Title</span>
        <input className="input" name="title" required maxLength={160} defaultValue={v.title} placeholder="e.g. Save button does nothing on the settings page" /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Page address (optional)</span>
          <input className="input" name="pageUrl" maxLength={1000} defaultValue={v.pageUrl} placeholder="https://app.example.com/settings" aria-label="Page URL" /></label>
        <TemplatePicker templates={mine} onPick={setTpl} />
      </div>
      <label className="field"><span className="label">What went wrong?</span>
        <textarea className="textarea" name="description" rows={3} defaultValue={v.description} /></label>
      <div className="stack" key={tpl?.id ?? "none"}>
        <label className="field"><span className="label">Steps to reproduce</span>
          <textarea className="textarea" name="steps" rows={3} defaultValue={v.steps ?? tpl?.steps} placeholder={"1. Go to …\n2. Click …\n3. See the error"} /></label>
        <div className="grid cols-2">
          <label className="field"><span className="label">Expected result</span>
            <input className="input" name="expected" maxLength={2000} defaultValue={v.expected ?? tpl?.expected} /></label>
          <label className="field"><span className="label">Actual result</span>
            <input className="input" name="actual" maxLength={2000} defaultValue={v.actual ?? tpl?.actual} /></label>
        </div>
        <label className="field"><span className="label">Browser, device, version</span>
          <input className="input" name="environment" maxLength={300} defaultValue={v.environment ?? tpl?.environment} placeholder="Chrome 131 · Windows 11 · app 2.4.0" /></label>
      </div>
      <TechDetails values={v} />
      <div className="grid cols-3">
        <label className="field"><span className="label">Severity (how bad)</span>
          <select className="select" name="severity" defaultValue={v.severity ?? "major"} aria-label="Severity">
            {SEVERITIES.map((x) => <option key={x} value={x}>{SEVERITY_LABEL[x]}: {SEVERITY_HELP[x].toLowerCase()}</option>)}
          </select></label>
        <label className="field"><span className="label">Found in release</span>
          <select className="select" name="foundIn" defaultValue={v.foundIn ?? ""} aria-label="Found in release" key={project}>
            <option value="">Not sure</option>
            {releases.filter((r) => r.project_id === project).map((r) => <option key={r.id} value={r.id}>{r.version}{r.released_on ? "" : " (not released)"}</option>)}
          </select></label>
        <label className="field"><span className="label">Labels</span>
          <input className="input" name="labels" defaultValue={v.labels} placeholder="checkout, mobile" maxLength={240} aria-label="Labels" /></label>
      </div>
      <Screenshots />
      <div><SubmitButton pending="Saving…"><Icon name="bug" size={16} /> Report bug</SubmitButton></div>
    </form>
  );
}

/** The resolution flow buttons for one bug. */
export function MoveForm({ bugId, moves, status }: { bugId: string; moves: Move[]; status: Status }) {
  const [state, action] = useActionState(moveAction, undefined);
  const formKey = useFormKey(state);
  const v = state?.values ?? {};
  const [reason, setReason] = useState(v.resolution ?? "");
  const canClose = moves.includes("close");
  const needsWhy = moves.includes("reopen") || canClose;
  return (
    <form action={action} className="stack" style={{ gap: 10 }} key={formKey}>
      <input type="hidden" name="bugId" value={bugId} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {moves.filter((m) => m !== "close").map((m) => <MoveButton key={m} move={m} primary={m !== "reopen"} />)}
      </div>
      {needsWhy && (
        <textarea className="textarea" name="comment" rows={2} defaultValue={v.comment}
          aria-label="Comment for this step" placeholder={status === "fixed" ? "Reopening? Say what still fails." : "Comment (needed to reopen or close)"} />
      )}
      {canClose && (
        <div className="close-box">
          <select className="select" name="resolution" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Close reason">
            <option value="">Close reason…</option>
            {(["wont_fix", "duplicate", "cannot_reproduce"] as const).map((r) => <option key={r} value={r}>{RESOLUTION_LABEL[r]}</option>)}
          </select>
          {reason === "duplicate" && (
            <input className="input" name="duplicate" defaultValue={v.duplicate} placeholder="WEB-12" aria-label="Duplicate of" style={{ width: 110 }} />
          )}
          <MoveButton move="close" primary={false} label="Close bug" />
        </div>
      )}
    </form>
  );
}

function MoveButton({ move, primary, label }: { move: Move; primary: boolean; label?: string }) {
  const { pending } = useFormStatus();
  const icon = move === "verify" || move === "fixed" ? "check" : move === "start" ? "bolt" : move === "reopen" ? "arrowLeft" : "x";
  return (
    <button type="submit" name="move" value={move} disabled={pending}
      className={`btn ${primary ? "btn-primary" : ""} ${move === "verify" ? "btn-ok" : ""}`}>
      <Icon name={icon} size={15} /> {label ?? MOVE_LABEL[move]}
    </button>
  );
}

export function MetaForm({ bugId, assigneeId, priority, team, severity, labels, foundIn, fixedIn, regression, releases }: {
  bugId: string; assigneeId: string | null; priority: string; team: Opt[];
  severity: string; labels: string[]; foundIn: string | null; fixedIn: string | null; regression: boolean; releases: Rel[];
}) {
  const [state, action] = useActionState(metaAction, undefined);
  const formKey = useFormKey(state);
  const relOpts = releases.map((r) => <option key={r.id} value={r.id}>{r.version}{r.released_on ? "" : " (next)"}</option>);
  return (
    <form action={action} className="stack" style={{ gap: 10 }} key={formKey}>
      <input type="hidden" name="bugId" value={bugId} />
      <label className="field"><span className="label">Assignee</span>
        <select className="select" name="assigneeId" defaultValue={assigneeId ?? ""} aria-label="Change assignee">
          <option value="">Unassigned</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
      <label className="field"><span className="label">Priority</span>
        <select className="select" name="priority" defaultValue={priority} aria-label="Change priority">
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select></label>
      <label className="field"><span className="label">Severity</span>
        <select className="select" name="severity" defaultValue={severity} aria-label="Change severity" title={SEVERITY_HELP[severity as "major"]}>
          {SEVERITIES.map((x) => <option key={x} value={x}>{SEVERITY_LABEL[x]}</option>)}
        </select></label>
      <label className="field"><span className="label">Labels</span>
        <input className="input" name="labels" defaultValue={state?.error ? state.values?.labels : labels.join(", ")} placeholder="checkout, mobile" maxLength={240} aria-label="Change labels" /></label>
      <div className="grid cols-2" style={{ gap: 8 }}>
        <label className="field"><span className="label">Found in</span>
          <select className="select" name="foundIn" defaultValue={foundIn ?? ""} aria-label="Found in"><option value="">—</option>{relOpts}</select></label>
        <label className="field"><span className="label">Fixed in</span>
          <select className="select" name="fixedIn" defaultValue={fixedIn ?? ""} aria-label="Fixed in"><option value="">—</option>{relOpts}</select></label>
      </div>
      <label className="row" style={{ gap: 6, fontSize: 14 }}>
        <input type="checkbox" name="regression" defaultChecked={regression} /> Regression (it worked before)
      </label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton className="btn btn-sm" pending="Saving…">Save changes</SubmitButton>
        {state?.message && <span className="faint" role="status">{state.message}</span>}
      </div>
    </form>
  );
}

export function CommentForm({ bugId }: { bugId: string }) {
  const [state, action] = useActionState(commentAction, undefined);
  const formKey = useFormKey(state);
  return (
    <form action={action} className="stack composer" style={{ gap: 8 }} key={formKey}>
      <input type="hidden" name="bugId" value={bugId} />
      <textarea className="textarea" name="body" rows={2} required placeholder="Write a comment…" aria-label="New comment"
        defaultValue={state?.error ? state.values?.body : ""} />
      {state?.error && <p className="form-error">{state.error}</p>}
      <div><SubmitButton className="btn btn-sm btn-primary" pending="Posting…">Post comment</SubmitButton></div>
    </form>
  );
}

export function AttachForm({ bugId }: { bugId: string }) {
  const [state, action] = useActionState(attachAction, undefined);
  const formKey = useFormKey(state);
  return (
    <form action={action} className="stack" style={{ gap: 10 }} key={formKey}>
      <input type="hidden" name="bugId" value={bugId} />
      <Screenshots label="Add screenshots or logs" />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton className="btn btn-sm btn-primary" pending="Uploading…">Attach</SubmitButton>
        {state?.message && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> {state.message}</span>}
      </div>
    </form>
  );
}

const COLORS = ["#2563eb", "#7c3aed", "#0f766e", "#dc2626", "#ea580c", "#db2777"];

export function NewProjectForm() {
  const [state, action] = useActionState(createProjectAction, undefined);
  const formKey = useFormKey(state);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={formKey}>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.message && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.message}</p>}
      <label className="field"><span className="label">Project name</span>
        <input className="input" name="name" required maxLength={60} defaultValue={v.name} placeholder="e.g. Admin dashboard" /></label>
      <label className="field"><span className="label">Short key (for bug numbers)</span>
        <input className="input mono" name="key" maxLength={6} defaultValue={v.key} placeholder="ADM" style={{ textTransform: "uppercase" }} /></label>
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
      <SubmitButton pending="Creating…">Create project</SubmitButton>
    </form>
  );
}

export function PublicReportForm({ token, templates = [] }: { token: string; templates?: Tpl[] }) {
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [state, action] = useActionState(publicReportAction, undefined);
  const formKey = useFormKey(state);
  const v = state?.values ?? {};
  // Filled after load so the team sees which browser was used (state + value: a ref-set hidden input is reset by React).
  const [env, setEnv] = useState(v.environment ?? "");
  useEffect(() => {
    if (env) return;
    const ua = navigator.userAgent;
    const browser = /Edg\/(\d+)/.exec(ua)?.[0].replace("Edg/", "Edge ") ?? /Firefox\/(\d+)/.exec(ua)?.[0].replace("/", " ")
      ?? /Chrome\/(\d+)/.exec(ua)?.[0].replace("/", " ") ?? (/Safari/.test(ua) ? "Safari" : "Browser");
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
    setEnv([browser, os, `${window.innerWidth}×${window.innerHeight}`].filter(Boolean).join(" · "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state?.ok) {
    return (
      <div className="stack" role="status" style={{ justifyItems: "center", textAlign: "center", padding: "24px 0" }}>
        <span className="empty-icon" style={{ background: "var(--ok-soft)", color: "var(--ok)" }}><Icon name="check" size={24} /></span>
        <h2 style={{ fontSize: 22 }}>Report sent</h2>
        <p className="muted">{state.message}</p>
        <a className="btn" href="">Report another bug</a>
      </div>
    );
  }
  return (
    <form action={action} className="stack" key={formKey}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="environment" value={env} />
      <div className="sr-only" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Your name</span>
          <input className="input" name="name" required maxLength={80} defaultValue={v.name} autoComplete="name" /></label>
        <label className="field"><span className="label">Email (optional)</span>
          <input className="input" name="email" type="email" maxLength={160} defaultValue={v.email} autoComplete="email" /></label>
      </div>
      <label className="field"><span className="label">Short summary</span>
        <input className="input" name="title" required maxLength={160} defaultValue={v.title} placeholder="e.g. Can't upload my profile photo" /></label>
      <label className="field"><span className="label">Page address (optional)</span>
        <input className="input" name="pageUrl" maxLength={1000} defaultValue={v.pageUrl} placeholder="Copy it from the address bar" aria-label="Page URL" /></label>
      <label className="field"><span className="label">What happened?</span>
        <textarea className="textarea" name="description" rows={4} defaultValue={v.description} /></label>
      <TemplatePicker templates={templates} onPick={setTpl} />
      <div className="stack" key={tpl?.id ?? "none"}>
        <label className="field"><span className="label">How can we see it too? (optional)</span>
          <textarea className="textarea" name="steps" rows={tpl ? 4 : 2} defaultValue={v.steps ?? tpl?.steps} /></label>
        {tpl && (
          <div className="grid cols-2">
            <label className="field"><span className="label">What you expected</span><input className="input" name="expected" maxLength={2000} defaultValue={v.expected ?? tpl.expected} /></label>
            <label className="field"><span className="label">What happened instead</span><input className="input" name="actual" maxLength={2000} defaultValue={v.actual ?? tpl.actual} /></label>
          </div>
        )}
      </div>
      <TechDetails values={v} />
      <Screenshots max={3} label="Screenshot (optional)" />
      {env && <p className="faint">We will include your browser details: {env}</p>}
      <div><SubmitButton pending="Sending…"><Icon name="arrowRight" size={16} /> Send report</SubmitButton></div>
    </form>
  );
}

export function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 8 }}>
      <input className="input mono" readOnly value={url} aria-label={label} onFocus={(e) => e.target.select()} />
      <button type="button" className="btn btn-sm" onClick={async () => {
        await navigator.clipboard?.writeText(url).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
        <Icon name={copied ? "check" : "external"} size={14} /> {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function NewReleaseForm({ projects }: { projects: (Opt & { key: string })[] }) {
  const [state, action] = useActionState(createReleaseAction, undefined);
  const formKey = useFormKey(state);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={formKey} aria-label="New release">
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.message && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.message}</p>}
      <label className="field"><span className="label">Project</span>
        <select className="select" name="projectId" defaultValue={v.projectId} aria-label="Release project">
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
        </select></label>
      <label className="field"><span className="label">Version</span>
        <input className="input mono" name="version" required maxLength={40} defaultValue={v.version} placeholder="2.6.0" aria-label="Version" /></label>
      <label className="field"><span className="label">Release date (leave empty if not released yet)</span>
        <input className="input" type="date" name="releasedOn" defaultValue={v.releasedOn} aria-label="Release date" /></label>
      <SubmitButton pending="Adding…">Add release</SubmitButton>
    </form>
  );
}
