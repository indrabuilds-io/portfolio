import { auth } from "@/lib/auth.ts";
import { invoiceByToken, invoicePdf } from "@/lib/invoices.ts";

/** Invoice PDF for the client, reachable only through the invoice's secret link. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const found = await invoiceByToken((await params).token);
  if (!found) return new Response("Not found", { status: 404 });
  const pdf = invoicePdf(found.inv, found.settings);
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${found.inv.label}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
