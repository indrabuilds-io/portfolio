import { auth } from "@/lib/auth.ts";
import { logoFor } from "@/lib/g8.ts";
import { serveFile } from "@/lib/serve.ts";

/** The agency's own logo, for the Brand page preview. */
export async function GET() {
  const s = await auth.getSession();
  if (!s) return new Response("Not found", { status: 404 });
  const f = await logoFor(s.workspaceId);
  if (!f) return new Response("Not found", { status: 404 });
  return serveFile(f, true);
}
