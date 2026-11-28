import { auth } from "@/lib/auth.ts";
import { attachmentFile, serveAttachment } from "@/lib/collab.ts";

/** Task attachments: members of the file's own workspace only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await attachmentFile(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveAttachment(f, new URL(req.url).searchParams.get("inline") === "1");
}
