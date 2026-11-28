import { auth } from "@/lib/auth.ts";
import { getInvoice, getSettings, invoicePdf } from "@/lib/invoices.ts";

/** Invoice PDF for the signed-in business. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const inv = await getInvoice(s.workspaceId, (await params).id);
  if (!inv) return new Response("Not found", { status: 404 });
  const pdf = invoicePdf(inv, await getSettings(s.workspaceId));
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${inv.label}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
