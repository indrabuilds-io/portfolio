import { auth } from "@/lib/auth.ts";
import { fileForAgency } from "@/lib/portal.ts";
import { serveFile } from "@/lib/serve.ts";

/** Agency team: files of their own workspace only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await fileForAgency(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveFile(f, new URL(req.url).searchParams.get("inline") === "1");
}
