import { createHash } from "node:crypto";
import { myRatings } from "@p10/core/ai-feedback.ts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, type IconName } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { SaveRecipeForm, StepBuilder } from "@/components/client.tsx";
import { PreviewPanel, QualityCard, RecipePanel } from "@/components/panels.tsx";
import { auth } from "@/lib/auth.ts";
import { applyRecipe, describe, FILTER_TESTS, isStep, passes, profile, suggest, type ColType, type FilterTest, type Step } from "@/lib/clean.ts";
import { previewStep } from "@/lib/preview.ts";
import { compareSchema, fitRecipe, interpret, quality } from "@/lib/quality.ts";
import { getRecipe, listRecipes } from "@/lib/recipes.ts";
import { instructionToStep } from "@/lib/assist.ts";
import { cleaned, getDataset } from "@/lib/datasets.ts";
import { clearStepsAction, deleteAction, deleteRecipeAction, removeStepAction, renameAction } from "../../../actions.ts";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; problems?: string; q?: string; preview?: string; ask?: string; recipe?: string; fcol?: string; ftest?: string; fval?: string }> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const d = s ? await getDataset(s.workspaceId, (await params).id) : null;
  return { title: d?.name ?? "Dataset" };
}

const TYPE_ICON: Record<ColType, IconName> = { number: "bolt", date: "clock", email: "mail", boolean: "check", text: "file", empty: "x" };
const PAGE = 50;

export default async function DatasetPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) notFound();
  const sp = await searchParams;
  const result = cleaned(d);
  const t = result.table;
  const profiles = profile(t);
  const suggestions = suggest(t, d.steps);
  const q = (sp.q ?? "").trim().toLowerCase();
  let indexes = t.rows.map((_, i) => i);
  if (sp.problems === "1") indexes = indexes.filter((i) => result.invalid.has(i));
  if (q) indexes = indexes.filter((i) => t.rows[i]!.some((v) => v.toLowerCase().includes(q)));
  // G11: filter by one column and a value (a view only; "Keep only these rows" turns it into a step).
  const fc = sp.fcol ? t.headers.indexOf(sp.fcol) : -1;
  const ft: FilterTest = sp.ftest && Object.hasOwn(FILTER_TESTS, sp.ftest) ? (sp.ftest as FilterTest) : "contains";
  const fv = (sp.fval ?? "").slice(0, 200);
  const filterOn = fc >= 0 && (fv !== "" || ft === "empty" || ft === "not_empty");
  if (filterOn) indexes = indexes.filter((i) => passes(t.rows[i]![fc]!, ft, fv));
  const filterStep: Step | null = filterOn ? { op: "filter", col: sp.fcol!, test: ft, value: ft === "empty" || ft === "not_empty" ? "" : fv } : null;
  const pages = Math.max(1, Math.ceil(indexes.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const shown = indexes.slice((page - 1) * PAGE, page * PAGE);
  const badRows = result.invalid.size;
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(sp.problems && { problems: sp.problems }), ...(sp.q && { q: sp.q }), ...(sp.fcol && { fcol: sp.fcol, ftest: ft, fval: fv }), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return p.size ? `?${p}` : "?";
  };
  const removed = d.rows.length - t.rows.length;
  const plain = (patch: Record<string, string>) => `/app/d/${d.id}${href({ preview: "", ...patch }).replace(/^\?$/, "")}`;
  const cancel = plain({ ask: "", recipe: "" });
  const meanings = interpret(t);
  const [recipes, recipe] = await Promise.all([listRecipes(s.workspaceId), sp.recipe ? getRecipe(s.workspaceId, sp.recipe) : null]);

  // What would the next step do? It comes from a suggestion, the step builder (?preview=) or a plain-English request (?ask=).
  let pending: { step: Step; note?: string; rate?: { ref: string; source: "ai" | "built-in"; initial: number } } | null = null;
  let askError = "";
  if (sp.preview) {
    try {
      const st = JSON.parse(sp.preview) as unknown;
      if (isStep(st)) pending = { step: st };
    } catch { /* ignore a broken link */ }
  } else if (sp.ask) {
    const r = await instructionToStep(s.workspaceId, sp.ask, t.headers);
    if ("error" in r) askError = r.error;
    else {
      const ref = `ask-${createHash("sha256").update(sp.ask.trim().toLowerCase()).digest("hex").slice(0, 16)}`;
      const initial = (await myRatings(s, "clean_assist", [ref]))[`clean_assist:${ref}`] ?? 0;
      pending = { step: r.step, note: r.source === "ai" ? r.note : "Understood by the built-in reader.", rate: { ref, source: r.source === "ai" ? "ai" : "built-in", initial } };
    }
  }
  const preview = pending ? previewStep(t, d.steps, pending.step) : null;
  const recipeView = recipe ? (() => {
    const fit = fitRecipe(recipe.steps, t.headers);
    const next = applyRecipe({ headers: d.headers, rows: d.rows }, [...d.steps, ...fit.steps]);
    return { fit, compare: compareSchema(recipe.steps, t.headers), rows: [t.rows.length, next.table.rows.length] as [number, number],
      q: [quality(t, d.steps).score, quality(next.table, [...d.steps, ...fit.steps]).score] as [number, number] };
  })() : null;
  const qBefore = quality({ headers: d.headers, rows: d.rows });
  const qNow = quality(t, d.steps);

  return (
    <>
      <div className="row between" style={{ marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <Link href="/app" className="btn btn-ghost btn-icon" aria-label="All datasets"><Icon name="arrowLeft" /></Link>
          <div style={{ minWidth: 0 }}>
            <form action={renameAction} className="rename">
              <input type="hidden" name="id" value={d.id} />
              <input className="title-input" name="datasetName" defaultValue={d.name} aria-label="Dataset name" maxLength={80} />
            </form>
            <p className="faint">
              {d.file_name} · {t.rows.length.toLocaleString("en")} rows{removed > 0 && ` (${removed} removed)`} · {t.headers.length} columns
            </p>
          </div>
        </div>
        <div className="toolbar">
          <Link href={`/app/d/${d.id}/map`} className="btn"><Icon name="list" /> Map columns</Link>
          <Link href={`/app/d/${d.id}/compare`} className="btn">Compare</Link>
          <Link href={`/app/d/${d.id}/history`} className="btn"><Icon name="clock" /> History</Link>
          <Link href={`/app/d/${d.id}/report`} className="btn"><Icon name="file" /> Report</Link>
          <a href={`/api/export/${d.id}?format=csv`} className="btn"><Icon name="download" /> CSV</a>
          <a href={`/api/export/${d.id}?format=xlsx`} className="btn btn-primary"><Icon name="download" /> Excel</a>
        </div>
      </div>

      <div className="studio">
        <aside className="stack" style={{ gap: 14 }}>
          <QualityCard before={qBefore} after={qNow} reportHref={`/app/d/${d.id}/report`} />

          <section className="card card-pad stack" style={{ gap: 8 }} aria-label="Describe a change">
            <h2 style={{ fontSize: 15 }}>Describe a change</h2>
            <form className="row" style={{ gap: 6 }} action={`/app/d/${d.id}`}>
              <input className="input" name="ask" defaultValue={sp.ask ?? ""} placeholder="e.g. title case Name" aria-label="Describe a change" maxLength={300} style={{ height: 36 }} />
              <button className="btn btn-sm"><Icon name="eye" size={14} /> Preview</button>
            </form>
            {askError && <p className="form-error" role="alert">{askError}</p>}
            <p className="faint" style={{ fontSize: 12, margin: 0 }}>Plain English, one change at a time. You always see a preview before anything changes.</p>
          </section>

          <section className="card card-pad stack" style={{ gap: 10 }}>
            <div className="row between">
              <h2 style={{ fontSize: 15 }}>Recommended fixes</h2>
              <span className={`badge ${suggestions.length ? "badge-warn" : "badge-ok"}`}>{suggestions.length || "All clear"}</span>
            </div>
            {suggestions.length === 0 && <p className="faint">No problems found. Add checks below to be sure.</p>}
            {suggestions.map((sg) => (
              <div key={sg.id} className={`sugg sev-${sg.severity}`}>
                <div style={{ minWidth: 0 }}>
                  <strong>{sg.title}</strong>
                  <p className="faint">{sg.detail}</p>
                </div>
                <Link href={plain({ ask: "", recipe: "", preview: JSON.stringify(sg.step) })} className="btn btn-sm btn-primary" aria-label={`Preview: ${sg.title}`}>Preview</Link>
              </div>
            ))}
          </section>

          <section className="card card-pad stack" style={{ gap: 10 }}>
            <div className="row between">
              <h2 style={{ fontSize: 15 }}>Recipe</h2>
              {d.steps.length > 0 && (
                <form action={clearStepsAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <SubmitButton className="btn btn-ghost btn-sm">Start over</SubmitButton>
                </form>
              )}
            </div>
            {d.steps.length === 0 && <p className="faint">No steps yet. Every fix you apply is listed here and can be undone.</p>}
            <ol className="recipe">
              {result.log.map((l, i) => (
                <li key={i} className={l.error ? "err" : ""}>
                  <span className="step-no">{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>{describe(l.step)}</div>
                    <div className="faint">{l.error ?? (l.step.op === "rule" ? "check" : `${l.changed.toLocaleString("en")} changed`)}</div>
                  </div>
                  <form action={removeStepAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="index" value={i} />
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Undo step ${i + 1}: ${describe(l.step)}`}><Icon name="x" size={14} /></button>
                  </form>
                </li>
              ))}
            </ol>
            <details className="builder">
              <summary className="btn btn-sm"><Icon name="plus" size={14} /> Add a step by hand</summary>
              <div style={{ marginTop: 10 }}><StepBuilder id={d.id} columns={t.headers} /></div>
            </details>
          </section>

          <section className="card card-pad stack" style={{ gap: 8 }} aria-label="Saved recipes">
            <h2 style={{ fontSize: 15 }}>Saved recipes</h2>
            <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Save these steps and use them again on next month's file.</p>
            {d.steps.length > 0 && <SaveRecipeForm id={d.id} />}
            {recipes.map((r) => (
              <div key={r.id} className="row between recipe-saved">
                <span style={{ minWidth: 0 }}><strong className="ellipsis">{r.name}</strong><span className="faint"> · {r.steps.length} steps</span></span>
                <span className="row" style={{ gap: 2 }}>
                  <Link href={plain({ ask: "", recipe: r.id })} className="btn btn-sm" aria-label={`Use recipe ${r.name}`}>Use</Link>
                  <form action={deleteRecipeAction}>
                    <input type="hidden" name="recipe" value={r.id} />
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete recipe ${r.name}`}><Icon name="trash" size={13} /></button>
                  </form>
                </span>
              </div>
            ))}
          </section>

          <form action={deleteAction}>
            <input type="hidden" name="id" value={d.id} />
            <SubmitButton className="btn btn-ghost btn-danger btn-sm" pending="Deleting…"><Icon name="trash" size={14} /> Delete dataset</SubmitButton>
          </form>
        </aside>

        <div className="stack" style={{ gap: 12, minWidth: 0 }}>
          {preview && pending && <PreviewPanel id={d.id} step={pending.step} p={preview} note={pending.note} cancel={cancel} rate={pending.rate} />}
          {recipe && recipeView && (
            <RecipePanel id={d.id} recipe={recipe} compare={recipeView.compare} adds={recipeView.fit.steps.length} skipped={recipeView.fit.skipped}
              rows={recipeView.rows} q={recipeView.q} cancel={cancel} />
          )}
          <div className="cols" data-scroll="Column summary">
            {profiles.map((p) => (
              <div key={p.name} className="col-chip" title={`Examples: ${p.examples.join(", ")}`}>
                <div className="row" style={{ gap: 6 }}>
                  <Icon name={TYPE_ICON[p.type]} size={13} />
                  <strong className="ellipsis">{p.name}</strong>
                </div>
                <div className="faint">{p.type} · {p.unique} unique</div>
                {meanings[p.index]!.meaning !== "Free text" && <div className="meaning" title={`How sure: ${meanings[p.index]!.confidence}`}>{meanings[p.index]!.meaning}</div>}
                <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                  {p.empty > 0 && <span className="pill">{p.empty} empty</span>}
                  {p.badForType > 0 && <span className="pill warn">{p.badForType} odd</span>}
                  {p.spaceIssues > 0 && <span className="pill warn">{p.spaceIssues} spaces</span>}
                  {!p.empty && !p.badForType && !p.spaceIssues && <span className="pill ok">clean</span>}
                </div>
              </div>
            ))}
          </div>

          <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
            <form className="search-box" role="search">
              <Icon name="search" />
              <input className="input" type="search" name="q" defaultValue={sp.q} placeholder="Search the data" aria-label="Search rows" />
              {sp.problems && <input type="hidden" name="problems" value={sp.problems} />}
            </form>
            <form className="row filter-box" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Filter by column">
              {sp.q && <input type="hidden" name="q" value={sp.q} />}
              {sp.problems && <input type="hidden" name="problems" value={sp.problems} />}
              <select className="select" name="fcol" defaultValue={fc >= 0 ? sp.fcol : ""} aria-label="Filter column" style={{ width: "auto", height: 36 }}>
                <option value="">Filter a column…</option>
                {t.headers.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
              <select className="select" name="ftest" defaultValue={ft} aria-label="Filter test" style={{ width: "auto", height: 36 }}>
                {Object.entries(FILTER_TESTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <input className="input" name="fval" defaultValue={fv} placeholder="value" aria-label="Filter value" maxLength={200} style={{ width: 140, height: 36 }} />
              <button className="btn btn-sm">Filter</button>
              {fc >= 0 && <Link href={href({ fcol: "", ftest: "", fval: "", page: "" })} className="btn btn-ghost btn-sm">Clear filter</Link>}
              {filterStep && <Link href={plain({ ask: "", recipe: "", preview: JSON.stringify(filterStep) })} className="btn btn-sm btn-primary">Keep only these rows…</Link>}
            </form>
            <nav className="tabs" aria-label="Rows">
              <Link href={href({ problems: "", page: "" })} aria-current={sp.problems !== "1"}>All rows</Link>
              <Link href={href({ problems: "1", page: "" })} aria-current={sp.problems === "1"}>Rows with problems ({badRows})</Link>
            </nav>
          </div>

          <div className="card grid-wrap" data-scroll="Data rows">
            <table className="data">
              <thead>
                <tr><th className="rn">#</th>{t.headers.map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i} className={result.invalid.has(i) ? "has-bad" : ""}>
                    <td className="rn">{i + 1}</td>
                    {t.rows[i]!.map((v, c) => {
                      const bad = result.invalid.get(i)?.get(c);
                      const spaced = v !== v.replace(/\s+/g, " ").trim();
                      return (
                        <td key={c} className={`${bad ? "bad" : ""} ${spaced ? "spaced" : ""} ${v === "" ? "blank" : ""}`} title={bad}>
                          {v === "" ? "—" : v}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={t.headers.length + 1} className="faint" style={{ padding: 24 }}>No rows to show.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="row between">
            <span className="faint">{indexes.length.toLocaleString("en")} rows · page {page} of {pages}</span>
            <div className="row" style={{ gap: 6 }}>
              {page > 1 && <Link href={href({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}
              {page < pages && <Link href={href({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
