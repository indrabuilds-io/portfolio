import { auth } from "@/lib/auth.ts";
import { fileForTeam } from "@/lib/bugs.ts";
import { serveFile } from "@/lib/serve.ts";

/** Team only: files of their own workspace. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await fileForTeam(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveFile(f, new URL(req.url).searchParams.get("inline") === "1");
}
