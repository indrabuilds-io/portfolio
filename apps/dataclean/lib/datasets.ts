import "server-only";
import { sql } from "@p10/core/db.ts";
import { applyRecipe, isStep, type Step } from "./clean.ts";
import { detectDelimiter, parseCsv, toTable, type Table } from "./csv.ts";
import { readXlsx } from "./xlsx.ts";
import { MAX_UPLOAD_BYTES } from "./g11-rules.ts";

/** Dataset storage, scoped to the signed-in workspace. The original table is never modified. */

/** G11: bigger files arrive in 1 MB parts (lib/g11.ts), so the limit is no longer the 2 MB request size. */
export const MAX_BYTES = MAX_UPLOAD_BYTES;
export const MAX_ROWS = 100_000;
export const MAX_COLS = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Dataset = { id: string; name: string; file_name: string; headers: string[]; rows: string[][]; steps: Step[]; created_at: Date; updated_at: Date };

export async function listDatasets(ws: string) {
  const rows = await sql()`select id, name, file_name, jsonb_array_length(rows) as row_count, jsonb_array_length(headers) as col_count,
      jsonb_array_length(steps) as step_count, updated_at
    from dc_datasets where workspace_id = ${ws} order by updated_at desc`;
  return rows as unknown as { id: string; name: string; file_name: string; row_count: number; col_count: number; step_count: number; updated_at: Date }[];
}

export async function getDataset(ws: string, id: string): Promise<Dataset | null> {
  if (!UUID.test(id)) return null;
  const [d] = await sql()`select * from dc_datasets where id = ${id} and workspace_id = ${ws}`;
  return (d ?? null) as Dataset | null;
}

/** Reads an uploaded CSV/TSV/XLSX into a table. The type is decided by the file's bytes, not its name. */
export function readUpload(name: string, bytes: Uint8Array): Table | { error: string } {
  if (bytes.byteLength === 0) return { error: "That file is empty." };
  if (bytes.byteLength > MAX_BYTES) return { error: `Files can be up to ${MAX_BYTES / 1024 / 1024} MB.` };
  let raw: string[][];
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip) {
    if (!/\.xlsx$/i.test(name)) return { error: "Only .xlsx Excel files are supported (not .xls or other zip files)." };
    try {
      raw = readXlsx(bytes);
    } catch {
      return { error: "This Excel file could not be read." };
    }
  } else {
    if (!/\.(csv|tsv|txt)$/i.test(name)) return { error: "Please upload a CSV, TSV or Excel (.xlsx) file." };
    const text = new TextDecoder("utf-8").decode(bytes);
    if (text.slice(0, 4096).includes("\u0000")) return { error: "This does not look like a text file." };
    raw = parseCsv(text, detectDelimiter(text));
  }
  const t = toTable(raw.map((r) => r.map((c) => c.slice(0, 2000))));
  if (!t.headers.length) return { error: "No data found in this file." };
  if (t.headers.length > MAX_COLS) return { error: `Files can have up to ${MAX_COLS} columns.` };
  if (t.rows.length > MAX_ROWS) return { error: `Files can have up to ${MAX_ROWS.toLocaleString("en")} rows.` };
  return t;
}

export async function createDataset(ws: string, fileName: string, t: Table) {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80) || "Untitled";
  const [d] = await sql()`insert into dc_datasets (workspace_id, name, file_name, headers, rows)
    values (${ws}, ${name}, ${fileName.slice(0, 120)}, ${sql().json(t.headers)}, ${sql().json(t.rows)}) returning id`;
  return d.id as string;
}

export async function setSteps(ws: string, id: string, steps: Step[]) {
  if (steps.length > 100 || !steps.every(isStep)) return { error: "That change is not valid." };
  await sql()`update dc_datasets set steps = ${sql().json(steps)}, updated_at = now() where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function renameDataset(ws: string, id: string, name: string) {
  const n = name.trim().slice(0, 80);
  if (!n || !UUID.test(id)) return;
  await sql()`update dc_datasets set name = ${n} where id = ${id} and workspace_id = ${ws}`;
}

export async function deleteDataset(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from dc_datasets where id = ${id} and workspace_id = ${ws}`;
}

export function cleaned(d: Dataset) {
  return applyRecipe({ headers: d.headers, rows: d.rows }, d.steps);
}
