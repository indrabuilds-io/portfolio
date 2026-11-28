import { storage } from "@p10/core/storage.ts";
import { auth } from "@/lib/auth.ts";
import { fileForTeam } from "@/lib/forms.ts";

/** Files people attached to answers. Team only; always a download, so nothing in a file can run in the app. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await fileForTeam(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  const bytes = await storage("formforge").get(f.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": f.mime, "Content-Disposition": `attachment; filename="${f.name.replace(/[^\w.\- ()]/g, "_")}"`,
      "Content-Length": String(bytes.byteLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
