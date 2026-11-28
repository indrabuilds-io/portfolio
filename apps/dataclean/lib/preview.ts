/**
 * SAFE CLEANING PREVIEW: what one more step would do, before it is applied. Pure, unit tested.
 * Every row is tagged with its position, the step runs on a copy, and the two tables are compared cell by cell.
 */
import { applyRecipe, describe, type Step } from "./clean.ts";
import type { Table } from "./csv.ts";

const TAG = "\u0000row";

export type Preview = {
  title: string; error: string | null;
  changedCells: number; changedRows: number; removedRows: number;
  columns: { added: string[]; removed: string[]; renamed: [string, string][] };
  samples: { row: number; col: string; before: string; after: string }[];
  removedSamples: { row: number; values: string[] }[];
  rowsBefore: number; rowsAfter: number;
};

/** `before` is the table after the current recipe; `rules` are the checks already in the recipe (they affect "remove failing rows"). */
export function previewStep(before: Table, rules: Step[], step: Step, maxSamples = 12): Preview {
  // Steps that act on "all columns" must not touch the hidden row tag.
  const s: Step = step.op === "dedupe" && !step.cols ? { op: "dedupe", cols: [...before.headers] } : step.op === "trim" && !step.col ? step : step;
  const tagged: Table = { headers: [TAG, ...before.headers], rows: before.rows.map((r, i) => [String(i), ...r]) };
  const res = applyRecipe(tagged, [...rules.filter((r) => r.op === "rule"), s]);
  const last = res.log.at(-1)!;
  const after = res.table;
  const tagCol = after.headers.indexOf(TAG);
  const headersAfter = after.headers.filter((h) => h !== TAG);
  const renamed: [string, string][] = step.op === "rename" && !last.error ? [[step.col, step.to]] : [];
  const nameAfter = (h: string) => (renamed.length && renamed[0]![0] === h ? renamed[0]![1] : h);
  const columns = {
    added: headersAfter.filter((h) => !before.headers.includes(h) && !renamed.some(([, to]) => to === h)),
    removed: before.headers.filter((h) => !headersAfter.includes(nameAfter(h))),
    renamed,
  };
  const kept = new Set<number>();
  const samples: Preview["samples"] = [];
  let changedCells = 0, changedRows = 0;
  for (const row of after.rows) {
    const i = Number(row[tagCol]);
    kept.add(i);
    const orig = before.rows[i]!;
    let rowChanged = false;
    before.headers.forEach((h, c) => {
      const ac = after.headers.indexOf(nameAfter(h));
      if (ac < 0) return;
      const v = row[ac]!;
      if (v !== orig[c]) {
        changedCells++;
        rowChanged = true;
        if (samples.length < maxSamples) samples.push({ row: i + 1, col: nameAfter(h), before: orig[c]!, after: v });
      }
    });
    if (rowChanged) changedRows++;
  }
  const removed = before.rows.map((_, i) => i).filter((i) => !kept.has(i));
  return {
    title: describe(step), error: last.error ?? null, changedCells, changedRows, removedRows: removed.length, columns, samples,
    removedSamples: removed.slice(0, maxSamples).map((i) => ({ row: i + 1, values: before.rows[i]! })),
    rowsBefore: before.rows.length, rowsAfter: after.rows.length,
  };
}

/** One short sentence for the preview header. */
export function summary(p: Preview) {
  if (p.error) return `This step cannot run: ${p.error}.`;
  const parts: string[] = [];
  if (p.changedCells) parts.push(`changes ${p.changedCells.toLocaleString("en")} cell${p.changedCells === 1 ? "" : "s"} in ${p.changedRows.toLocaleString("en")} row${p.changedRows === 1 ? "" : "s"}`);
  if (p.removedRows) parts.push(`removes ${p.removedRows.toLocaleString("en")} row${p.removedRows === 1 ? "" : "s"}`);
  if (p.columns.removed.length) parts.push(`removes column ${p.columns.removed.map((c) => `“${c}”`).join(", ")}`);
  if (p.columns.renamed.length) parts.push(`renames “${p.columns.renamed[0]![0]}” to “${p.columns.renamed[0]![1]}”`);
  if (!parts.length) return "This step changes nothing in the data right now.";
  return `This step ${parts.join(" and ")}.`;
}
