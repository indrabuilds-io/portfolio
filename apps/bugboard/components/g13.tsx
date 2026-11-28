"use client";

import { useActionState, useState } from "react";
import { SubmitButton, useResetKey } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { applySuggestionAction, deleteTemplateAction, saveTemplateAction } from "@/app/actions.ts";

export type Tpl = { id: string; name: string; steps: string; expected: string; actual: string; environment: string };
type St = { error?: string; ok?: boolean; message?: string; values?: Record<string, string> } | undefined;

/** "Start from a template": fills the reproduction fields (the form remounts them with the template's text). */
export function TemplatePicker({ templates, onPick }: { templates: Tpl[]; onPick: (t: Tpl | null) => void }) {
  if (!templates.length) return null;
  return (
    <label className="field"><span className="label">Start from a template</span>
      <select className="select" defaultValue="" aria-label="Reproduction template" onChange={(e) => onPick(templates.find((t) => t.id === e.target.value) ?? null)}>
        <option value="">None</option>
        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
  );
}

/** Pasted console errors and failed requests. Secrets are removed on the server before anything is saved. */
export function TechDetails({ values, open = false }: { values: Record<string, string>; open?: boolean }) {
  return (
    <details className="tech" open={open || !!values.consoleLog || !!values.networkLog}>
      <summary className="btn btn-sm btn-ghost">Console and network details (optional)</summary>
      <div className="stack" style={{ marginTop: 8 }}>
        <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
          In the browser press F12. From <strong>Console</strong>, copy the red errors; from <strong>Network</strong>, copy the failed requests (status 4xx or 5xx).
          Passwords, tokens, cookies and keys are removed before saving.
        </p>
        <label className="field"><span className="label">Console errors</span>
          <textarea className="textarea mono" name="consoleLog" rows={4} maxLength={20000} defaultValue={values.consoleLog} placeholder="Uncaught TypeError: Cannot read properties of undefined…" /></label>
        <label className="field"><span className="label">Failed network requests</span>
          <textarea className="textarea mono" name="networkLog" rows={3} maxLength={20000} defaultValue={values.networkLog} placeholder="POST /api/checkout 500" /></label>
      </div>
    </details>
  );
}

export function ApplySuggestion({ refId, severity, labels, label }: { refId: string; severity: string; labels: string[]; label: string }) {
  const [state, action] = useActionState<St, FormData>(applySuggestionAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 8 }}>
      <input type="hidden" name="ref" value={refId} />
      <input type="hidden" name="severity" value={severity} />
      <input type="hidden" name="labels" value={labels.join(",")} />
      <SubmitButton className="btn btn-sm" pending="Applying…">{label}</SubmitButton>
      {state?.ok && <span className="badge badge-ok" role="status">{state.message}</span>}
      {state?.error && <span className="form-error" role="alert">{state.error}</span>}
    </form>
  );
}

/** The developer handoff: Markdown to copy into a ticket or PR, or download. */
export function Handoff({ markdown, fileName }: { markdown: string; fileName: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <textarea className="textarea mono" readOnly value={markdown} rows={10} aria-label="Developer handoff" style={{ fontSize: 12.5 }} />
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className="btn btn-sm btn-primary" onClick={async () => {
          await navigator.clipboard.writeText(markdown).then(() => setCopied(true), () => setCopied(false));
        }}><Icon name="check" size={13} /> {copied ? "Copied" : "Copy for a developer"}</button>
        <a className="btn btn-sm" download={fileName} href={`data:text/markdown;charset=utf-8,${encodeURIComponent(markdown)}`}><Icon name="download" size={13} /> Download .md</a>
      </div>
    </div>
  );
}

export function TemplateForm({ projects }: { projects: { id: string; name: string; key: string }[] }) {
  const [state, action] = useActionState<St, FormData>(saveTemplateAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  // A new key after each save empties the fields; an error keeps what was typed.
  const k = useResetKey(state?.ok ? state : null);
  return (
    <form action={action} className="stack" key={k}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}>{state.message}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Template name</span>
          <input className="input" name="templateName" required maxLength={60} defaultValue={v.templateName} placeholder="e.g. Checkout problem" /></label>
        <label className="field"><span className="label">For project</span>
          <select className="select" name="projectId" defaultValue={v.projectId ?? ""} aria-label="Template project">
            <option value="">Every project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
          </select></label>
      </div>
      <label className="field"><span className="label">Steps</span>
        <textarea className="textarea" name="steps" rows={3} required defaultValue={v.steps} placeholder={"1. Add an item to the cart\n2. Go to checkout\n3. Pay with a test card"} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Expected</span><input className="input" name="expected" defaultValue={v.expected} maxLength={2000} /></label>
        <label className="field"><span className="label">Actual (what usually goes wrong)</span><input className="input" name="actual" defaultValue={v.actual} maxLength={2000} /></label>
      </div>
      <label className="field"><span className="label">Environment hint</span><input className="input" name="environment" defaultValue={v.environment} maxLength={300} placeholder="Browser · device · app version" /></label>
      <div><SubmitButton pending="Saving…">Save template</SubmitButton></div>
    </form>
  );
}

export function DeleteTemplate({ id, name }: { id: string; name: string }) {
  return (
    <form action={deleteTemplateAction}>
      <input type="hidden" name="template" value={id} />
      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete template ${name}`}><Icon name="trash" size={13} /></button>
    </form>
  );
}
