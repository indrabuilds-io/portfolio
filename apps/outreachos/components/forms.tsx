"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import {
  addJobAction, addSkillAction, confirmEligibilityAction, deleteJobAction, deleteProjectAction, importCsvAction, saveProfileAction, saveProjectAction,
} from "@/app/actions.ts";
import { parseJobPosting } from "@/lib/job-parse.ts";

type St = { error?: string; ok?: boolean; message?: string; values?: Record<string, string>; link?: string } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : `ok:${s?.ok ? "1" : "0"}`);
const REMOTE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site", unknown: "Not stated" } as const;

/** Paste a posting → fields are read live → check and correct them → save. */
export function PasteJobForm() {
  const [state, action] = useActionState(addJobAction, undefined);
  const [text, setText] = useState(state?.values?.description ?? "");
  const parsed = useMemo(() => (text.trim() ? parseJobPosting(text) : null), [text]);
  // Fields follow the text until the person edits them.
  const [edits, setEdits] = useState<Record<string, string>>(state?.values ?? {});
  const val = (k: "title" | "company" | "location" | "salary") => edits[k] ?? parsed?.[k] ?? "";
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setEdits({ ...edits, [k]: e.target.value });
  return (
    <form action={action} className="paste-grid">
      <div className="card card-pad stack">
        <label className="field"><span className="label">Paste the job posting</span>
          <textarea className="textarea" name="description" rows={16} required maxLength={30000} value={text}
            onChange={(e) => setText(e.target.value)} placeholder={"Full-Stack Engineer at Brightwave\nLocation: Remote (worldwide)\n\nWe are looking for…"} /></label>
        <label className="field"><span className="label">Link to the original (optional)</span>
          <input className="input" name="source_url" type="url" placeholder="https://…" defaultValue={state?.values?.source_url} /></label>
        <p className="faint" style={{ fontSize: 12.5 }}>The link is saved as the source only. OutreachOS never opens or copies job sites for you.</p>
      </div>
      <div className="card card-pad stack" aria-label="What we read">
        <h2 style={{ fontSize: 16 }}>Check before saving</h2>
        {state?.error && (
          <p className="form-error" role="alert">{state.error} {state.link && <Link href={state.link} className="link-accent">Open the saved job</Link>}</p>
        )}
        <label className="field"><span className="label">Job title</span><input className="input" name="title" required maxLength={160} value={val("title")} onChange={set("title")} /></label>
        <label className="field"><span className="label">Company</span><input className="input" name="company" required maxLength={120} value={val("company")} onChange={set("company")} /></label>
        <label className="field"><span className="label">Location</span><input className="input" name="location" maxLength={160} value={val("location")} onChange={set("location")} /></label>
        <label className="field"><span className="label">Salary (as written)</span><input className="input" name="salary" maxLength={80} value={val("salary")} onChange={set("salary")} /></label>
        {parsed && (
          <div className="stack" style={{ gap: 6 }}>
            <span className="faint" style={{ fontSize: 13 }}>
              {REMOTE_LABEL[parsed.remote]} · {parsed.min_years === null ? "experience not stated" : `${parsed.min_years}+ years`}
            </span>
            <div className="chips" aria-label="Skills found">
              {parsed.skills.length ? parsed.skills.map((k) => <span key={k} className="chip">{k}</span>) : <span className="faint" style={{ fontSize: 13 }}>No known skills found yet</span>}
            </div>
          </div>
        )}
        <div><SubmitButton pending="Saving…"><Icon name="check" size={16} /> Save job</SubmitButton></div>
      </div>
    </form>
  );
}

export function CsvImportForm() {
  const [state, action] = useActionState(importCsvAction, undefined);
  return (
    <form action={action} className="card card-pad stack" style={{ maxWidth: 720 }} key={errKey(state)}>
      <label className="field"><span className="label">CSV file</span>
        <input className="input" type="file" name="file" accept=".csv,text/csv,.txt" required style={{ paddingTop: 8 }} aria-label="CSV file" /></label>
      <p className="faint" style={{ fontSize: 13 }}>
        Needs columns named <span className="kbd">title</span> and <span className="kbd">company</span>. Optional: <span className="kbd">link</span>,{" "}
        <span className="kbd">location</span>, <span className="kbd">salary</span>, <span className="kbd">description</span>. Up to 500 rows; jobs you already saved are skipped.
      </p>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.message}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton pending="Importing…"><Icon name="upload" size={16} /> Import</SubmitButton>
        {state?.ok && <Link href="/app" className="btn">See jobs</Link>}
      </div>
    </form>
  );
}

export function DeleteJobButton({ id, title }: { id: string; title: string }) {
  return (
    <form action={deleteJobAction} onSubmit={(e) => { if (!confirm(`Delete “${title}”?`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost btn-danger btn-sm" aria-label="Delete job"><Icon name="trash" size={14} /> Delete</button>
    </form>
  );
}

// ---------- Profile ----------

export function ProfileForm({ p }: { p: Record<string, string | null> }) {
  const [state, action] = useActionState(saveProfileAction, undefined);
  const v = state?.error ? state.values ?? {} : p;
  return (
    <form action={action} className="card card-pad stack" key={state?.error ? errKey(state) : JSON.stringify(p)} aria-label="Profile">
      <div className="grid cols-2">
        <label className="field"><span className="label">Name</span><input className="input" name="name" required maxLength={80} defaultValue={v.name ?? ""} /></label>
        <label className="field"><span className="label">Headline</span><input className="input" name="headline" maxLength={160} defaultValue={v.headline ?? ""} /></label>
        <label className="field"><span className="label">Where you live</span><input className="input" name="location" maxLength={80} defaultValue={v.location ?? ""} /></label>
        <label className="field"><span className="label">Working hours / time zone</span><input className="input" name="timezone" maxLength={120} defaultValue={v.timezone ?? ""} /></label>
        <label className="field"><span className="label">Years of experience</span><input className="input" name="years_experience" inputMode="decimal" maxLength={5} defaultValue={v.years_experience ?? ""} /></label>
        <label className="field"><span className="label">GitHub</span><input className="input" name="github_url" type="url" defaultValue={v.github_url ?? ""} placeholder="https://github.com/…" /></label>
      </div>
      <label className="field"><span className="label">Portfolio</span><input className="input" name="portfolio_url" type="url" defaultValue={v.portfolio_url ?? ""} /></label>
      <label className="field"><span className="label">Short summary</span><textarea className="textarea" name="summary" rows={3} maxLength={2000} defaultValue={v.summary ?? ""} /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save profile</SubmitButton>
        {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved</span>}
      </div>
    </form>
  );
}

export function AddSkillForm() {
  const [state, action] = useActionState(addSkillAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="add-skill" key={errKey(state)}>
      <input className="input" name="name" required maxLength={60} placeholder="Skill, e.g. GraphQL" aria-label="New skill" defaultValue={v.name} />
      <select className="select" name="level" defaultValue={v.level || "working"} aria-label="New skill level">
        <option value="strong">Strong</option><option value="working">Working</option><option value="learning">Learning</option>
      </select>
      <input className="input" name="evidence" maxLength={500} placeholder="Evidence: where you used it" aria-label="New skill evidence" defaultValue={v.evidence} />
      <SubmitButton className="btn btn-sm" pending="Adding…">Add skill</SubmitButton>
      {state?.error && <p className="form-error" style={{ gridColumn: "1 / -1" }}>{state.error}</p>}
    </form>
  );
}

export function ProjectForm({ p }: { p?: { id: string; name: string; description: string; live_url: string; github_url: string; tech: string[] } }) {
  const [state, action] = useActionState(saveProjectAction, undefined);
  const v = state?.error ? state.values ?? {} : { name: p?.name ?? "", description: p?.description ?? "", live_url: p?.live_url ?? "", github_url: p?.github_url ?? "", tech: p?.tech.join(", ") ?? "" };
  const rk = useResetKey(state);
  return (
    <form action={action} className="stack" key={state?.error ? errKey(state) : `${p?.id ?? "new"}:${rk}`}>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid cols-2">
        <label className="field"><span className="label">Project name</span><input className="input" name="name" required maxLength={80} defaultValue={v.name} /></label>
        <label className="field"><span className="label">Tech used (comma separated)</span><input className="input" name="tech" defaultValue={v.tech} placeholder="Next.js, PostgreSQL" /></label>
        <label className="field"><span className="label">Live demo link</span><input className="input" name="live_url" type="url" defaultValue={v.live_url} /></label>
        <label className="field"><span className="label">GitHub link</span><input className="input" name="github_url" type="url" defaultValue={v.github_url} /></label>
      </div>
      <label className="field"><span className="label">What it does</span><textarea className="textarea" name="description" rows={2} maxLength={600} defaultValue={v.description} /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">{p ? "Save project" : "Add project"}</SubmitButton>
        {p && (
          <button type="submit" formAction={deleteProjectAction} className="btn btn-ghost btn-danger btn-sm" formNoValidate
            onClick={(e) => { if (!confirm(`Remove “${p.name}”?`)) e.preventDefault(); }}>
            <Icon name="trash" size={14} /> Remove
          </button>
        )}
      </div>
    </form>
  );
}

/** Record what the employer told you. It is shown instead of the text check, which stays visible. */
export function ConfirmEligibilityForm({ id, current, note }: { id: string; current: "yes" | "no" | null; note: string }) {
  const [state, action] = useActionState(confirmEligibilityAction, undefined);
  const [open, setOpen] = useState(false);
  if (!open || state?.ok)
    return (
      <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>
        <Icon name="check" size={14} /> {current ? "Change what the employer told you" : "I checked with the employer"}
      </button>
    );
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label="Employer answer">
      <input type="hidden" name="id" value={id} />
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label">Does this employer hire people living in India?</legend>
        <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="radio" name="answer" value="yes" defaultChecked={current === "yes"} required /> Yes, they told me</label>
        <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="radio" name="answer" value="no" defaultChecked={current === "no"} /> No</label>
        {current && <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="radio" name="answer" value="clear" /> Clear my answer</label>}
      </fieldset>
      <label className="field"><span className="label">How you know (optional)</span>
        <input className="input" name="note" maxLength={500} defaultValue={note} placeholder="e.g. Recruiter email, 12 Nov" /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save answer</SubmitButton>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
