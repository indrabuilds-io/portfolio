import "server-only";
import { sql } from "@p10/core/db.ts";
import { isStep, type Step } from "./clean.ts";
import { MAX_UPLOAD_BYTES } from "./g11-rules.ts";

/**
 * G11 server side: processing history and chunked uploads.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HistoryEntry = { id: number; kind: string; detail: string; user_name: string; steps: Step[]; rows_after: number; created_at: Date };

/** One line per change. Each keeps the recipe as it was afterwards, so any point can be restored. */
export async function logHistory(ws: string, datasetId: string, user: string, kind: string, detail: string, steps: Step[], rowsAfter: number) {
  await sql()`insert into dc_history (workspace_id, dataset_id, kind, detail, user_name, steps, rows_after)
    values (${ws}, ${datasetId}, ${kind}, ${detail.slice(0, 300)}, ${user.slice(0, 120)}, ${sql().json(steps)}, ${rowsAfter})`;
  // Keep the newest 200 entries per dataset.
  await sql()`delete from dc_history where dataset_id = ${datasetId} and id < (
    select id from dc_history where dataset_id = ${datasetId} order by id desc offset 199 limit 1)`;
}

export async function listHistory(ws: string, datasetId: string, limit = 200) {
  if (!UUID.test(datasetId)) return [];
  return (await sql()`select id, kind, detail, user_name, steps, rows_after, created_at from dc_history
    where workspace_id = ${ws} and dataset_id = ${datasetId} order by id desc limit ${limit}`) as unknown as HistoryEntry[];
}

export async function historyEntry(ws: string, datasetId: string, id: number) {
  if (!UUID.test(datasetId) || !Number.isSafeInteger(id)) return null;
  const [h] = await sql()`select id, kind, detail, user_name, steps, rows_after, created_at from dc_history
    where workspace_id = ${ws} and dataset_id = ${datasetId} and id = ${id}`;
  if (!h) return null;
  const e = h as unknown as HistoryEntry;
  return Array.isArray(e.steps) && e.steps.every(isStep) ? e : null;
}

// ---------- Chunked upload ----------

/**
 * Stores one part. Returns the whole file once every part is in (parts are then deleted).
 * Parts from other workspaces are invisible; unfinished uploads older than a day are cleared.
 */
export async function savePart(ws: string, uploadId: string, idx: number, total: number, bytes: Uint8Array) {
  if (!UUID.test(uploadId)) return { error: "Bad upload id." };
  if (!Number.isInteger(total) || total < 1 || total > 64 || !Number.isInteger(idx) || idx < 0 || idx >= total) return { error: "Bad part number." };
  return sql().begin(async (tx) => {
    await tx`delete from dc_upload_parts where created_at < now() - interval '1 day'`;
    const [other] = await tx`select workspace_id, total from dc_upload_parts where upload_id = ${uploadId} limit 1`;
    if (other && (other.workspace_id !== ws || other.total !== total)) return { error: "This upload belongs to someone else." };
    const [{ size }] = await tx`select coalesce(sum(length(bytes)), 0)::int as size from dc_upload_parts where upload_id = ${uploadId} and idx <> ${idx}`;
    if ((size as number) + bytes.byteLength > MAX_UPLOAD_BYTES) return { error: `Files can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` };
    await tx`insert into dc_upload_parts (upload_id, workspace_id, idx, total, bytes) values (${uploadId}, ${ws}, ${idx}, ${total}, ${bytes})
      on conflict (upload_id, idx) do update set bytes = excluded.bytes`;
    const parts = await tx`select idx, bytes from dc_upload_parts where upload_id = ${uploadId} order by idx`;
    if (parts.length < total) return { done: false as const, received: parts.length };
    await tx`delete from dc_upload_parts where upload_id = ${uploadId}`;
    const chunks = parts.map((p) => p.bytes as Uint8Array);
    const all = new Uint8Array(chunks.reduce((a, c) => a + c.byteLength, 0));
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.byteLength; }
    return { done: true as const, bytes: all };
  });
}
