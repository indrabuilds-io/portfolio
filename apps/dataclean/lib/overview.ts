import "server-only";
import { sql } from "@p10/core/db.ts";
import { cleaned, type Dataset } from "./datasets.ts";
import { quality } from "./quality.ts";
import { HISTORY_LABEL } from "./g11-rules.ts";

/**
 * U5 dashboard data (UI/UX plan part 6, DataClean): data quality at a glance, what needs attention,
 * recent processing and downloads. Computed from the real datasets and their history.
 */
export async function overview(ws: string) {
  const rows = (await sql()`select * from dc_datasets where workspace_id = ${ws} order by updated_at desc limit 24`) as unknown as Dataset[];
  const items = rows.map((d) => {
    const r = cleaned(d);
    const now = quality(r.table, d.steps);
    const before = quality({ headers: d.headers, rows: d.rows });
    const keys = new Set(r.table.rows.map((x) => x.map((v) => v.trim().toLowerCase()).join("\u0001")));
    const duplicates = r.table.rows.length - keys.size;
    return { id: d.id, name: d.name, file: d.file_name, rows: r.table.rows.length, cols: r.table.headers.length, steps: d.steps.length,
      updated: d.updated_at, score: now.score, before: before.score, duplicates, invalid: r.invalid.size };
  });
  const history = await sql()`select h.kind, h.detail, h.created_at, d.name from dc_history h join dc_datasets d on d.id = h.dataset_id
    where h.workspace_id = ${ws} order by h.created_at desc, h.id desc limit 6`;
  const [{ downloads }] = await sql()`select count(*)::int as downloads from dc_history where workspace_id = ${ws} and kind = 'export' and created_at > now() - interval '7 days'`;
  const [{ recipes }] = await sql()`select count(*)::int as recipes from dc_recipes where workspace_id = ${ws}`;
  const avg = items.length ? Math.round(items.reduce((a, i) => a + i.score, 0) / items.length) : 100;
  return {
    items,
    attention: items.filter((i) => i.score < 90 || i.duplicates > 0 || i.invalid > 0).sort((a, b) => a.score - b.score).slice(0, 4),
    issues: items.reduce((a, i) => a + i.duplicates + i.invalid, 0),
    avg,
    downloads: downloads as number,
    recipes: recipes as number,
    history: history.map((h) => ({ label: HISTORY_LABEL[h.kind as string] ?? (h.kind as string), detail: h.detail as string, at: h.created_at as Date, name: h.name as string })),
  };
}
