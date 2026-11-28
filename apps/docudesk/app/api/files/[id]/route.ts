import { storage } from "@p10/core/storage.ts";
import { auth } from "@/lib/auth.ts";
import { getDocument, versionFile } from "@/lib/docs.ts";

/** Serves a file only to signed-in members of the workspace that owns it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const found = await getDocument(s.workspaceId, (await params).id);
  if (!found) return new Response("Not found", { status: 404 });
  const v = new URL(req.url).searchParams.get("v");
  const old = v ? await versionFile(s.workspaceId, found.id, Number(v)) : null;
  if (v && !old) return new Response("Not found", { status: 404 });
  const doc = old ?? found;
  const bytes = await storage("docudesk").get(doc.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  const inline = new URL(req.url).searchParams.get("inline") === "1" && doc.mime === "application/pdf";
  const safeName = doc.file_name.replace(/[^\w.\- ()]/g, "_");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": doc.mime.startsWith("text/") ? `${doc.mime}; charset=utf-8` : doc.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Chrome will not show PDFs inside a sandbox, so only downloads get the strict policy.
      ...(inline ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
    },
  });
}
