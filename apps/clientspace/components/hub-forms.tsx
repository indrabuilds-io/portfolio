"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { addMilestoneAction, addRequestAction, addTaskAction, fulfilRequestAction, summaryWithClaudeAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const keyOf = (s: St) => (s?.error ? `e:${s.error}` : `ok:${s?.ok ? Math.random() : 0}`);

export function MilestoneForm({ clientId, projectId }: { clientId: string; projectId?: string | null }) {
  const [state, action] = useActionState(addMilestoneAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="inline-add" key={keyOf(state)} aria-label="Add a milestone">
      <input type="hidden" name="clientId" value={clientId} />{projectId && <input type="hidden" name="projectId" value={projectId} />}
      <input className="input" name="title" required maxLength={120} placeholder="Milestone, e.g. Design approved" aria-label="Milestone title" defaultValue={v.title} />
      <input className="input" type="date" name="due" aria-label="Milestone date" defaultValue={v.due} />
      <SubmitButton className="btn btn-sm" pending="Adding…">Add</SubmitButton>
      {state?.error && <p className="form-error" style={{ gridColumn: "1 / -1" }}>{state.error}</p>}
    </form>
  );
}

export function RequestForm({ clientId, templates, projectId }: { clientId: string; templates: { key: string; name: string; count: number }[]; projectId?: string | null }) {
  const [state, action] = useActionState(addRequestAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const [tpl, setTpl] = useState(v.template ?? "");
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={keyOf(state)} aria-label="Ask for a file">
      <input type="hidden" name="clientId" value={clientId} />{projectId && <input type="hidden" name="projectId" value={projectId} />}
      <select className="select" name="template" value={tpl} onChange={(e) => setTpl(e.target.value)} aria-label="Request template">
        <option value="">One file…</option>
        {templates.map((t) => <option key={t.key} value={t.key}>Template: {t.name} ({t.count} files)</option>)}
      </select>
      {!tpl && <>
        <input className="input" name="title" maxLength={120} placeholder="What you need, e.g. Logo in SVG" aria-label="Requested file" defaultValue={v.title} />
        <input className="input" name="note" maxLength={500} placeholder="Note for the client (optional)" aria-label="Request note" defaultValue={v.note} />
      </>}
      <div className="row" style={{ gap: 8 }}>
        <input className="input" type="date" name="due" aria-label="Needed by" defaultValue={v.due} style={{ maxWidth: 180 }} />
        <SubmitButton className="btn btn-sm btn-primary" pending="Asking…">{tpl ? "Ask for these files" : "Ask for the file"}</SubmitButton>
      </div>
      {state?.error && <p className="form-error">{state.error}</p>}
    </form>
  );
}

export function TaskForm({ clientId, projectId }: { clientId: string; projectId?: string | null }) {
  const [state, action] = useActionState(addTaskAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="inline-add" key={keyOf(state)} aria-label="Add a client task">
      <input type="hidden" name="clientId" value={clientId} />{projectId && <input type="hidden" name="projectId" value={projectId} />}
      <input className="input" name="title" required maxLength={160} placeholder="Task for the client, e.g. Book a review call" aria-label="Client task" defaultValue={v.title} />
      <input className="input" type="date" name="due" aria-label="Task date" defaultValue={v.due} />
      <SubmitButton className="btn btn-sm" pending="Adding…">Add</SubmitButton>
      {state?.error && <p className="form-error" style={{ gridColumn: "1 / -1" }}>{state.error}</p>}
    </form>
  );
}

export function SummaryCard({ clientId, builtIn, canUseAi, rating = 0 }: { clientId: string; builtIn: string; canUseAi: boolean; rating?: number }) {
  const [text, setText] = useState(builtIn);
  const [source, setSource] = useState<"ai" | "built-in">("built-in");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="card card-pad stack summary" aria-label="Activity summary" style={{ gap: 8 }}>
      <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 15 }} className="row"><Icon name="sparkles" size={14} /> Summary</h2>
        <span className="row" style={{ gap: 8 }}>
          <span className={`badge ${source === "ai" ? "badge-accent" : ""}`}>{source === "ai" ? "Claude" : "Built-in"}</span>
          {canUseAi && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(async () => {
            const r = await summaryWithClaudeAction(clientId).catch(() => ({ error: "Could not reach Claude." }));
            if ("error" in r) setErr(r.error ?? "Could not reach Claude."); else { setText(r.text); setSource("ai"); setErr(""); }
          })}>{busy ? "Writing…" : "Ask Claude"}</button>}
        </span>
      </div>
      <p style={{ margin: 0, lineHeight: 1.6 }}>{text}</p>
      {err && <p className="form-error" style={{ fontSize: 12.5 }}>{err}</p>}
      <AiRating key={source} feature="activity_summary" refId={`c-${clientId}`} source={source} initial={rating} action={rateAiAction} label="Was this summary useful?" />
    </section>
  );
}

/** Client portal: send the file a request asked for. */
export function FulfilForm({ token, requestId, title }: { token: string; requestId: string; title: string }) {
  const [state, action] = useActionState(fulfilRequestAction, undefined);
  return (
    <form action={action} className="row fulfil" style={{ gap: 8, flexWrap: "wrap" }} key={state?.error ?? "f"}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="file" name="file" required aria-label={`File for ${title}`} className="file-pick" />
      <SubmitButton className="btn btn-primary btn-sm" pending="Sending…"><Icon name="upload" size={14} /> Send</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
    </form>
  );
}

export function CopyText({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true)).catch(() => {})}>
      <Icon name="file" size={14} /> {done ? "Copied" : label}
    </button>
  );
}
