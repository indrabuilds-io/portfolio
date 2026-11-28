import { auth } from "@/lib/auth.ts";
import { serveAttachment } from "@/lib/files.ts";
import { attachmentForAgent } from "@/lib/tickets.ts";

/** Agents: attachments of their own workspace only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await attachmentForAgent(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveAttachment(f, new URL(req.url).searchParams.get("inline") === "1");
}
