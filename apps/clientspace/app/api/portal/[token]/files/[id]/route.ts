import { auth } from "@/lib/auth.ts";
import { fileForPortal } from "@/lib/portal.ts";
import { serveFile } from "@/lib/serve.ts";

/** Client portal: only files of the client space the secret link belongs to. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  await auth.ready();
  const { token, id } = await params;
  const f = await fileForPortal(token, id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveFile(f, new URL(req.url).searchParams.get("inline") === "1");
}
