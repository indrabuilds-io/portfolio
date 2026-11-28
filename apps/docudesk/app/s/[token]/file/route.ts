import { storage } from "@p10/core/storage.ts";
import { openShare } from "@/lib/docs.ts";

/** Download through a share link. Same checks as the page: expired, turned off or trashed → no file. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await openShare((await params).token, false);
  if (!r) return new Response("Not found", { status: 404 });
  if ("gone" in r) return new Response(r.gone, { status: 410 });
  const bytes = await storage("docudesk").get(r.doc.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": r.doc.mime.startsWith("text/") ? `${r.doc.mime}; charset=utf-8` : r.doc.mime,
      "Content-Disposition": `attachment; filename="${r.doc.file_name.replace(/[^\w.\- ()]/g, "_")}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
