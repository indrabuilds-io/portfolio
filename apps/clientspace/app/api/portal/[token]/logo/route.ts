import { auth } from "@/lib/auth.ts";
import { logoFor } from "@/lib/g8.ts";
import { portalByToken } from "@/lib/portal.ts";
import { serveFile } from "@/lib/serve.ts";

/** The agency logo shown on a client portal: only through a valid portal link. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const c = await portalByToken((await params).token);
  const f = c ? await logoFor(c.workspace_id) : null;
  if (!f) return new Response("Not found", { status: 404 });
  return serveFile(f, true);
}
