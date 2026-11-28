"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { applyPriorityAction, triageAction } from "@/app/actions.ts";
import { PRIORITY_LABEL } from "@/lib/flow.ts";
import type { Triage } from "@/lib/triage.ts";
import { PriorityBadge } from "./bits.tsx";

/** "AI triage": suggested priority with a reason, plus likely duplicate bugs. */
export function TriagePanel({ bugId, priority, rating = 0 }: { bugId: string; priority: string; rating?: number }) {
  const router = useRouter();
  const [result, setResult] = useState<Triage | { error: string } | null>(null);
  const [busy, start] = useTransition();
  const [applied, setApplied] = useState(false);

  const run = () =>
    start(async () => {
      setApplied(false);
      setResult(await triageAction(bugId).catch(() => ({ error: "Could not run triage. Please try again." })));
    });

  return (
    <div className="card side-card ai-card" aria-label="AI triage" role="region">
      <div className="row between">
        <h2 className="h-sec row" style={{ gap: 6, margin: 0 }}><Icon name="sparkles" size={14} /> AI triage</h2>
        {result && !("error" in result) && <span className={`badge ${result.source === "ai" ? "badge-accent" : ""}`}>{result.source === "ai" ? "Claude" : "Built-in"}</span>}
      </div>
      {!result && <p className="faint">Suggests a priority and checks older bugs for the same problem.</p>}
      {result && "error" in result && <p className="form-error">{result.error}</p>}
      {result && !("error" in result) && (
        <div className="stack" style={{ gap: 10 }} role="status">
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className="faint">Suggested:</span> <PriorityBadge priority={result.priority} />
          </div>
          <p className="ai-reason">{result.reason}</p>
          {result.priority !== priority && !applied && (
            <button type="button" className="btn btn-sm" disabled={busy}
              onClick={() => start(async () => {
                await applyPriorityAction(bugId, result.priority);
                setApplied(true);
                router.refresh();
              })}>
              Use {PRIORITY_LABEL[result.priority]}
            </button>
          )}
          {applied && <span className="badge badge-ok"><Icon name="check" size={12} /> Priority updated</span>}
          <div className="stack" style={{ gap: 6 }}>
            <span className="faint">{result.duplicates.length ? "Possible duplicates:" : "No likely duplicates found."}</span>
            {result.duplicates.map((d) => (
              <Link key={d.ref} href={`/app/b/${d.ref}`} className="dup">
                <strong className="mono">{d.ref}</strong> <span className="ellipsis">{d.title}</span>
                <small className="faint">{d.why}</small>
              </Link>
            ))}
          </div>
          {result.note && <p className="faint ai-note">{result.note}</p>}
          <AiRating key={result.source} feature="triage" refId={`b-${bugId}`} source={result.source} initial={rating} action={rateAiAction} label="Was this triage useful?" />
        </div>
      )}
      <button type="button" className="btn btn-sm" onClick={run} disabled={busy}>
        <Icon name="sparkles" size={14} /> {busy ? "Thinking…" : result ? "Run again" : "Suggest priority & find duplicates"}
      </button>
    </div>
  );
}
