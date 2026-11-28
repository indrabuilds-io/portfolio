import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { storage } from "@p10/core/storage.ts";
import { detectType, safeName } from "./filetype.ts";

export type Upload = { name: string; bytes: Uint8Array };
export type Stored = { name: string; mime: string; size: number; key: string };
export type Attachment = { id: string; message_id: number; name: string; mime: string; size_bytes: number };

export const MAX_FILES = 3;

/** Checks every file first (type from its bytes, size), then stores them. Nothing is stored if one fails. */
export async function storeUploads(ws: string, uploads: Upload[]): Promise<{ stored: Stored[] } | { error: string }> {
  if (uploads.length > MAX_FILES) return { error: `Attach up to ${MAX_FILES} files.` };
  const checked = [];
  for (const u of uploads) {
    const name = safeName(u.name);
    const t = detectType(name, u.bytes);
    if ("error" in t) return { error: `${name}: ${t.error}` };
    checked.push({ name, mime: t.mime, bytes: u.bytes });
  }
  const store = storage("helpdesk");
  const stored: Stored[] = [];
  for (const c of checked) {
    const key = `${ws}/${randomUUID()}`;
    await store.put(key, c.bytes, c.mime);
    stored.push({ name: c.name, mime: c.mime, size: c.bytes.byteLength, key });
  }
  return { stored };
}

export async function removeStored(files: Stored[]) {
  for (const f of files) await storage("helpdesk").remove(f.key).catch(() => {});
}

export async function insertAttachments(tx: TransactionSql<Record<string, unknown>>, ws: string, ticketId: string, messageId: number, files: Stored[]) {
  for (const f of files) {
    await tx`insert into hd_attachments (workspace_id, ticket_id, message_id, name, mime, size_bytes, storage_key)
      values (${ws}, ${ticketId}, ${messageId}, ${f.name}, ${f.mime}, ${f.size}, ${f.key})`;
  }
}

/** Sends a stored file. Images, PDFs and text may show inline; the sandbox stops anything from running. */
export async function serveAttachment(f: { name: string; mime: string; storage_key: string }, wantInline: boolean) {
  const bytes = await storage("helpdesk").get(f.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  const inline = wantInline && (f.mime === "application/pdf" || f.mime.startsWith("image/") || f.mime === "text/plain");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": f.mime === "text/plain" ? "text/plain; charset=utf-8" : f.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.name.replace(/[^\w.\- ()]/g, "_")}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      ...(inline && f.mime === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
