"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { insightsAction, saveFactAction } from "@/app/actions.ts";
import type { SavedInsights } from "@/lib/insights.ts";
import { fieldKey } from "@/lib/insight-rules.ts";

/** Summary, category and key facts for one document. Facts link to their page; unverified facts are marked. */
export function InsightsPanel({ id, initial, pdf, rating = 0, fields = {}, canEdit = true }: {
  id: string; initial: SavedInsights | null; pdf: boolean; rating?: number; fields?: Record<string, string>; canEdit?: boolean;
}) {
  const [saved, setSaved] = useState<Record<string, string>>(fields);
  const [fieldMsg, setFieldMsg] = useState("");
  const [saving, startSave] = useTransition();
  const save = (label: string, value: string) => startSave(async () => {
    const r = await saveFactAction(id, label, value).catch(() => ({ error: "Could not save the field." }));
    if ("error" in r) setFieldMsg(r.error);
    else { setSaved({ ...saved, [r.key]: value.slice(0, 200) }); setFieldMsg(`Saved “${r.key}” as a custom field.`); }
  });
  const [data, setData] = useState<SavedInsights | { error: string } | null>(initial);
  const [busy, start] = useTransition();
  const run = () => start(async () => setData(await insightsAction(id).catch(() => ({ error: "Could not read the document. Please try again." }))));

  return (
    <section className="card card-pad stack insights" aria-label="Document insights">
      <div className="row between">
        <h2 className="row" style={{ fontSize: 15, gap: 6 }}><Icon name="sparkles" size={15} /> Insights</h2>
        {data && !("error" in data) && (
          <span className={`badge ${data.source === "ai" ? "badge-accent" : ""}`}>{data.source === "ai" ? "Claude" : "Built-in"}</span>
        )}
      </div>
      {!data && <p className="faint">A short summary, the document type and its key facts with page numbers.</p>}
      {data && "error" in data && <p className="form-error">{data.error}</p>}
      {data && !("error" in data) && (
        <div className="stack" style={{ gap: 10 }} role="status">
          <span className="badge badge-info" style={{ justifySelf: "start" }}>{data.category}</span>
          <p className="insight-summary">{data.summary}</p>
          {data.facts.length > 0 && (
            <dl className="facts">
              {data.facts.map((f, i) => (
                <div key={i} className="fact">
                  <dt>{f.label}</dt>
                  <dd>
                    <strong>{f.value}</strong>{" "}
                    {pdf ? <Link href={`?tab=text`} className="faint">p. {f.page}</Link> : <span className="faint">p. {f.page}</span>}
                    {!f.verified && <span className="badge badge-warn" title="This value was not found in the document text">Unverified</span>}
                    {canEdit && (saved[fieldKey(f.label)] === f.value.replace(/\s+/g, " ").trim().slice(0, 200)
                      ? <span className="badge badge-ok">In custom fields</span>
                      : <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => save(f.label, f.value)} aria-label={`Save ${f.label} as a custom field`}>Save as field</button>)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {data.source === "built-in" && <p className="faint" style={{ fontSize: 12 }}>The summary uses sentences copied from the document. {data.note}</p>}
          {fieldMsg && <p className="faint" role="status" style={{ fontSize: 12.5, margin: 0 }}>{fieldMsg}</p>}
          <AiRating feature="insights" refId={id} source={data.source} initial={rating} action={rateAiAction} />
        </div>
      )}
      <button type="button" className="btn btn-sm" onClick={run} disabled={busy} style={{ justifySelf: "start" }}>
        <Icon name="sparkles" size={14} /> {busy ? "Reading…" : data && !("error" in data) ? "Refresh" : "Summarize & extract facts"}
      </button>
    </section>
  );
}
