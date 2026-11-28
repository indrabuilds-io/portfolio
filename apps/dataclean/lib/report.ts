import { applyRecipe, describe, profile } from "./clean.ts";
import type { Dataset } from "./datasets.ts";
import { interpret, quality } from "./quality.ts";

/** Everything that happened to a dataset, for the report page and the Markdown download. */
export function buildReport(d: Dataset) {
  const original = { headers: d.headers, rows: d.rows };
  const res = applyRecipe(original, d.steps);
  const before = quality(original);
  const after = quality(res.table, d.steps);
  const failing = res.invalid.size;
  const checks = d.steps.filter((s) => s.op === "rule").map(describe);
  return {
    name: d.name, file: d.file_name,
    rowsIn: d.rows.length, rowsOut: res.table.rows.length, colsIn: d.headers.length, colsOut: res.table.headers.length,
    before, after, failing, checks,
    steps: res.log.map((l, i) => ({ n: i + 1, text: describe(l.step), changed: l.step.op === "rule" ? null : l.changed, error: l.error ?? null })),
    columns: interpret(res.table).map((c, i) => ({ ...c, empty: profile(res.table)[i]!.empty })),
  };
}

export function reportMarkdown(r: ReturnType<typeof buildReport>, at = new Date()) {
  const lines = [
    `# Processing report: ${r.name}`, "",
    `Source file: ${r.file}  `, `Created: ${at.toISOString().slice(0, 16).replace("T", " ")} UTC`, "",
    "## Summary", "",
    `- Rows: ${r.rowsIn} in, ${r.rowsOut} out (${r.rowsIn - r.rowsOut} removed)`,
    `- Columns: ${r.colsIn} in, ${r.colsOut} out`,
    `- Quality score: ${r.before.score} before, ${r.after.score} after`,
    `- Rows still failing checks: ${r.failing}`, "",
    "## Quality", "", "| Part | Before | After |", "|---|---|---|",
    ...(["completeness", "validity", "uniqueness", "tidiness"] as const).map((k) => `| ${k[0]!.toUpperCase() + k.slice(1)} | ${r.before[k]} | ${r.after[k]} |`), "",
    "## Steps", "",
    ...(r.steps.length ? r.steps.map((s) => `${s.n}. ${s.text}: ${s.error ? `could not run (${s.error})` : s.changed === null ? "check" : `${s.changed} changed`}`) : ["No steps."]), "",
    "## Columns", "", "| Column | Holds | Empty |", "|---|---|---|",
    ...r.columns.map((c) => `| ${c.column.replace(/\|/g, "/")} | ${c.meaning}${c.confidence === "guess" ? "" : ` (${c.confidence})`} | ${c.empty} |`), "",
  ];
  return lines.join("\n");
}
