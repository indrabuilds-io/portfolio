import { serveAttachment } from "@/lib/files.ts";
import { attachmentForCustomer } from "@/lib/tickets.ts";

/** Customers: files on their own ticket, never files attached to internal notes. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const f = await attachmentForCustomer(token, id);
  if (!f) return new Response("Not found", { status: 404 });
  return serveAttachment(f, new URL(req.url).searchParams.get("inline") === "1");
}
