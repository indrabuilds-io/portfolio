import Link from "next/link";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { describe, type Step } from "@/lib/clean.ts";
import { summary, type Preview } from "@/lib/preview.ts";
import type { Quality } from "@/lib/quality.ts";
import { applyPreviewAction, applyRecipeAction } from "@/app/actions.ts";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { rateAiAction } from "@/app/account-actions.ts";

const Cell = ({ v }: { v: string }) => (v === "" ? <span className="faint">(empty)</span> : <span className="pv-val">{v}</span>);

/** SAFE CLEANING PREVIEW: what a step would do. Nothing is changed until Apply. */
export function PreviewPanel({ id, step, p, note, cancel, rate }: { id: string; step: Step; p: Preview; note?: string; cancel: string; rate?: { ref: string; source: "ai" | "built-in"; initial: number } }) {
  return (
    <section className="card card-pad preview stack" aria-label="Preview" style={{ gap: 12 }}>
      <div className="row between" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <p className="eyebrow"><Icon name="eye" size={12} /> Preview · nothing has changed yet</p>
          <h2 style={{ fontSize: 18 }}>{p.title}</h2>
          <p className={p.error ? "form-error" : "muted"} style={{ margin: "4px 0 0" }}>{summary(p)}</p>
          {p.rowsAfter !== p.rowsBefore && <p className="faint" style={{ margin: "2px 0 0" }}>{p.rowsBefore.toLocaleString("en")} rows → {p.rowsAfter.toLocaleString("en")} rows</p>}
          {note && <p className="faint" style={{ margin: "2px 0 0" }}>{note}</p>}
          {rate && <AiRating feature="clean_assist" refId={rate.ref} source={rate.source} initial={rate.initial} action={rateAiAction} label="Did it understand you?" />}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Link href={cancel} className="btn">Cancel</Link>
          {!p.error && (
            <form action={applyPreviewAction}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="step" value={JSON.stringify(step)} />
              <SubmitButton pending="Applying…">Apply this step</SubmitButton>
            </form>
          )}
        </div>
      </div>
      {p.samples.length > 0 && (
        <div className="table-wrap">
          <table className="table pv-table" aria-label="Changes">
            <thead><tr><th>Row</th><th>Column</th><th>Before</th><th>After</th></tr></thead>
            <tbody>
              {p.samples.map((x, i) => (
                <tr key={i}><td className="faint">{x.row}</td><td>{x.col}</td><td className="pv-before"><Cell v={x.before} /></td><td className="pv-after"><Cell v={x.after} /></td></tr>
              ))}
            </tbody>
          </table>
          {p.changedCells > p.samples.length && <p className="faint" style={{ margin: "6px 0 0" }}>Showing the first {p.samples.length} of {p.changedCells.toLocaleString("en")} changes.</p>}
        </div>
      )}
      {p.removedSamples.length > 0 && (
        <div className="table-wrap">
          <table className="table pv-table" aria-label="Rows to remove">
            <thead><tr><th>Row</th><th>Would be removed</th></tr></thead>
            <tbody>
              {p.removedSamples.map((x) => (
                <tr key={x.row}><td className="faint">{x.row}</td><td className="pv-before">{x.values.some((v) => v.trim()) ? x.values.filter((v) => v.trim()).join(" · ") : <span className="faint">(empty row)</span>}</td></tr>
              ))}
            </tbody>
          </table>
          {p.removedRows > p.removedSamples.length && <p className="faint" style={{ margin: "6px 0 0" }}>Showing the first {p.removedSamples.length} of {p.removedRows.toLocaleString("en")} rows.</p>}
        </div>
      )}
    </section>
  );
}

type Compare = { matched: string[]; missing: { column: string; similar: string | null }[]; unused: string[] };

export function RecipePanel({ id, recipe, compare, adds, skipped, rows, q, cancel }: {
  id: string; recipe: { id: string; name: string }; compare: Compare; adds: number; skipped: Step[];
  rows: [number, number]; q: [number, number]; cancel: string;
}) {
  return (
    <section className="card card-pad preview stack" aria-label="Use recipe" style={{ gap: 12 }}>
      <div className="row between" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <p className="eyebrow"><Icon name="eye" size={12} /> Preview · nothing has changed yet</p>
          <h2 style={{ fontSize: 18 }}>Use “{recipe.name}” on this dataset</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            Adds {adds} step{adds === 1 ? "" : "s"}{skipped.length ? `, skips ${skipped.length}` : ""}. Rows {rows[0].toLocaleString("en")} → {rows[1].toLocaleString("en")}. Quality {q[0]} → {q[1]}.
          </p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Link href={cancel} className="btn">Cancel</Link>
          {adds > 0 && (
            <form action={applyRecipeAction}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="recipe" value={recipe.id} />
              <SubmitButton pending="Applying…">Apply recipe</SubmitButton>
            </form>
          )}
        </div>
      </div>
      <div className="schema" aria-label="Column comparison">
        <h3>Columns the recipe uses</h3>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {compare.matched.map((c) => <span key={c} className="pill ok">{c}</span>)}
          {compare.missing.map((m) => m.similar
            ? <span key={m.column} className="pill info">{m.column} → {m.similar}</span>
            : <span key={m.column} className="pill bad">{m.column}: not in this file</span>)}
          {!compare.matched.length && !compare.missing.length && <span className="faint">None (the recipe works on whole rows).</span>}
        </div>
        {compare.unused.length > 0 && <p className="faint" style={{ margin: "8px 0 0" }}>Not touched by the recipe: {compare.unused.join(", ")}.</p>}
        {skipped.length > 0 && (
          <ul className="skipped">
            {skipped.map((s, i) => <li key={i}>Skipped: {describe(s)} (column not found)</li>)}
          </ul>
        )}
      </div>
    </section>
  );
}

export function QualityCard({ before, after, reportHref }: { before: Quality; after: Quality; reportHref: string }) {
  const parts = [["Completeness", "completeness"], ["Validity", "validity"], ["Uniqueness", "uniqueness"], ["Tidiness", "tidiness"]] as const;
  const tone = (n: number) => (n >= 90 ? "ok" : n >= 70 ? "warn" : "bad");
  return (
    <section className="card card-pad stack" aria-label="Data quality" style={{ gap: 10 }}>
      <div className="row between">
        <h2 style={{ fontSize: 15 }}>Data quality</h2>
        <Link href={reportHref} className="btn btn-ghost btn-sm"><Icon name="file" size={14} /> Report</Link>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "baseline" }}>
        <strong className={`q-score q-${tone(after.score)}`}>{after.score}</strong>
        <span className="faint">out of 100{after.score !== before.score ? ` · was ${before.score} in the original file` : ""}</span>
      </div>
      {parts.map(([label, k]) => (
        <div key={k} className="q-row">
          <span>{label}</span>
          <span className="q-bar"><span className={`q-${tone(after[k])}`} style={{ width: `${after[k]}%` }} /></span>
          <span className="num">{after[k]}</span>
        </div>
      ))}
      <p className="faint" style={{ fontSize: 12, margin: 0 }}>Filled cells, values that fit their column and checks, rows that are not duplicates, cells without stray spaces.</p>
    </section>
  );
}
