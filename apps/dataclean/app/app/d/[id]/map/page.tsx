import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { MappingForm, type MapRow } from "@/components/g11.tsx";
import { auth } from "@/lib/auth.ts";
import { applyRecipe } from "@/lib/clean.ts";
import { cleaned, getDataset } from "@/lib/datasets.ts";
import { parseTargets, suggestMapping } from "@/lib/g11-rules.ts";
import { getRecipe, listRecipes } from "@/lib/recipes.ts";

export const metadata = { title: "Map columns" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ targets?: string; recipe?: string }> };

/** G11 manual column mapping: start from this file's columns, a typed list of wanted columns, or a saved recipe's output. */
export default async function MapPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) notFound();
  const sp = await searchParams;
  const t = cleaned(d).table;
  const sources = t.headers;
  const recipe = sp.recipe ? await getRecipe(s.workspaceId, sp.recipe) : null;
  // A recipe's output columns = its steps run on an empty table with the columns it was made from.
  const targets = recipe ? applyRecipe({ headers: recipe.headers, rows: [] }, recipe.steps).table.headers
    : sp.targets ? parseTargets(sp.targets) : [];
  const example = (col: string) => t.rows.find((r) => r[sources.indexOf(col)]?.trim())?.[sources.indexOf(col)] ?? "";
  let rows: MapRow[];
  if (targets.length) {
    const guess = suggestMapping(targets, sources);
    rows = targets.map((out, i) => ({ out, from: guess[i] ?? "__empty", note: guess[i] ? `e.g. ${example(guess[i]!)}` : "No matching column found" }));
    // Columns of the file that no target uses are listed last, left out, so they can still be kept.
    for (const src of sources) if (!guess.includes(src)) rows.push({ out: src, from: "__skip", note: `Not in the target · e.g. ${example(src)}` });
  } else rows = sources.map((src) => ({ out: src, from: src, note: example(src) ? `e.g. ${example(src)}` : "" }));
  const recipes = await listRecipes(s.workspaceId);
  const matched = targets.length ? rows.filter((r, i) => i < targets.length && r.from !== "__empty").length : 0;

  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 6 }}>
        <Link href={`/app/d/${d.id}`} className="btn btn-ghost btn-icon" aria-label="Back to the dataset"><Icon name="arrowLeft" /></Link>
        <PageHead title="Map columns" sub={`${d.name} · ${sources.length} columns now. Rename, reorder, leave out or add columns in one step.`} />
      </div>
      <section className="card card-pad stack" style={{ gap: 10, marginBottom: 14 }} aria-label="Map to a target">
        <h2 style={{ fontSize: 15 }}>Map to a target layout (optional)</h2>
        <form className="row" style={{ gap: 6, flexWrap: "wrap" }} action={`/app/d/${d.id}/map`}>
          <input className="input" name="targets" defaultValue={sp.targets ?? ""} placeholder="Wanted columns, e.g. Email, Name, Phone, Company" aria-label="Wanted columns" maxLength={2000} style={{ flex: 1, minWidth: 240 }} />
          <button className="btn">Suggest matches</button>
        </form>
        {recipes.length > 0 && (
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="faint">Or match a saved recipe&apos;s columns:</span>
            {recipes.slice(0, 8).map((r) => <Link key={r.id} href={`/app/d/${d.id}/map?recipe=${r.id}`} className="btn btn-sm" aria-current={recipe?.id === r.id}>{r.name}</Link>)}
          </div>
        )}
        {targets.length > 0 && (
          <p className="faint" style={{ margin: 0 }} role="status">
            {matched} of {targets.length} target columns matched automatically (same name, a common synonym or a close spelling). Check each line before applying.
          </p>
        )}
      </section>
      <MappingForm id={d.id} rows={rows} sources={sources} key={`${sp.targets ?? ""}|${sp.recipe ?? ""}`} />
    </>
  );
}
