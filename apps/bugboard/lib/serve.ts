import "server-only";
import { storage } from "@p10/core/storage.ts";

/** Sends a stored file. Images, PDFs and logs may show inline; the sandbox stops anything from running. */
export async function serveFile(f: { name: string; mime: string; storage_key: string }, wantInline: boolean) {
  const bytes = await storage("bugboard").get(f.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  const viewable = f.mime === "application/pdf" || f.mime.startsWith("image/") || f.mime === "text/plain";
  const inline = wantInline && viewable;
  const name = f.name.replace(/[^\w.\- ()]/g, "_");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": f.mime === "text/plain" ? "text/plain; charset=utf-8" : f.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      // Chrome will not show PDFs inside a sandbox, so PDFs shown inline skip it.
      ...(inline && f.mime === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}
