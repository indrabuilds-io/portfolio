"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { addDraftsAction, draftTasksAction, summaryWithClaudeAction } from "@/app/actions.ts";

type D = { title: string; due_date: string | null; priority: "low" | "medium" | "high"; assignee: string | null; assignee_name: string | null };

const fmt = (d: string) => new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));

/** Type a sentence → review drafted tasks → add the ones you want. Nothing is saved before "Add". */
export function DraftTasksPanel({ projectId }: { projectId: string }) {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<(D & { keep: boolean })[] | null>(null);
  const [info, setInfo] = useState<{ source: string; note?: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();

  const draft = () => start(async () => {
    setMsg("");
    const r = await draftTasksAction(text).catch(() => null);
    if (!r) { setMsg("Could not draft tasks. Please try again."); return; }
    setDrafts(r.drafts.map((d) => ({ ...d, keep: true })));
    setInfo({ source: r.source, note: r.note });
    if (!r.drafts.length) setMsg("No tasks found. Try “Book the venue by Friday, send invites next week”.");
  });

  const add = () => start(async () => {
    const chosen = (drafts ?? []).filter((d) => d.keep && d.title.trim());
    const r = await addDraftsAction(projectId, chosen).catch(() => ({ error: "Could not add the tasks." }));
    if ("error" in r) { setMsg(r.error ?? "Could not add the tasks."); return; }
    setMsg(`Added ${r.count} task${r.count === 1 ? "" : "s"} to the first column.`);
    setDrafts(null);
    setText("");
    router.refresh();
  });

  const kept = drafts?.filter((d) => d.keep).length ?? 0;
  return (
    <div className="card card-pad stack add-col-pop draft-pop">
      <label className="field"><span className="label">Describe the work in a sentence</span>
        <textarea className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
          placeholder="Book the venue by Friday, send invitations for Mei next week and urgent: order the catering tomorrow" /></label>
      <button type="button" className="btn btn-sm ai-btn" onClick={draft} disabled={busy || text.trim().length < 3} style={{ justifySelf: "start" }}>
        <Icon name="sparkles" size={14} /> {busy && !drafts ? "Drafting…" : "Draft tasks"}
      </button>
      {drafts && drafts.length > 0 && (
        <div className="stack" style={{ gap: 6 }} aria-label="Drafted tasks" role="group">
          <p className="faint" style={{ fontSize: 12.5 }}>
            <span className={`badge ${info?.source === "ai" ? "badge-accent" : ""}`}>{info?.source === "ai" ? "Claude" : "Built-in"}</span>{" "}
            Check each task, untick what you don&apos;t want.{info?.note ? ` ${info.note}` : ""}
          </p>
          <AiRating feature="task_drafts" refId={`p-${projectId}`} source={info?.source === "ai" ? "ai" : "built-in"} action={rateAiAction} label="Were these drafts useful?" />
          {drafts.map((d, i) => (
            <div key={i} className="draft-row">
              <input type="checkbox" checked={d.keep} aria-label={`Keep “${d.title}”`}
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))} />
              <input className="input" value={d.title} aria-label={`Task ${i + 1} title`} maxLength={200}
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              <span className="draft-meta">
                {d.due_date && <span className="mini"><Icon name="clock" size={12} /> {fmt(d.due_date)}</span>}
                {d.assignee_name && <span className="mini"><Icon name="users" size={12} /> {d.assignee_name.split(" ")[0]}</span>}
                {d.priority === "high" && <span className="mini blocked">High</span>}
              </span>
            </div>
          ))}
          <button type="button" className="btn btn-primary btn-sm" onClick={add} disabled={busy || !kept} style={{ justifySelf: "start" }}>
            {busy ? "Adding…" : `Add ${kept} task${kept === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
      {msg && <p className={msg.startsWith("Added") ? "badge badge-ok" : "faint"} role="status" style={{ justifySelf: "start" }}>{msg}</p>}
    </div>
  );
}

export function ClaudeSummary({ projectId, builtIn, canUseAi, rating = 0 }: { projectId: string; builtIn: string; canUseAi: boolean; rating?: number }) {
  const [text, setText] = useState(builtIn);
  const [source, setSource] = useState<"ai" | "built-in">("built-in");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 16 }} className="row"><Icon name="sparkles" size={15} /> Summary</h2>
        <span className="row" style={{ gap: 8 }}>
          <span className={`badge ${source === "ai" ? "badge-accent" : ""}`}>{source === "ai" ? "Claude" : "Built-in"}</span>
          {canUseAi && (
            <button type="button" className="btn btn-sm ai-btn" disabled={busy} onClick={() => start(async () => {
              const r = await summaryWithClaudeAction(projectId).catch(() => ({ error: "Could not reach Claude." }));
              if ("error" in r) setErr(r.error); else { setText(r.text); setSource("ai"); setErr(""); }
            })}>{busy ? "Writing…" : "Ask Claude"}</button>
          )}
        </span>
      </div>
      <p className="summary-text">{text}</p>
      {err && <p className="form-error" style={{ fontSize: 12.5 }}>{err}</p>}
      <p className="faint" style={{ fontSize: 12 }}>Built from the numbers on this page{source === "ai" ? " — check it before sharing" : ""}.</p>
      <AiRating key={source} feature="project_summary" refId={`p-${projectId}`} source={source} initial={rating} action={rateAiAction} label="Was this summary useful?" />
    </div>
  );
}
