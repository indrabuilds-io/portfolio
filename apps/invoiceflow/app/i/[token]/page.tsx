import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { InvoicePaper } from "@/components/InvoicePaper.tsx";
import { auth } from "@/lib/auth.ts";
import { invoiceByToken } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";
import { fmtDate } from "@/components/bits.tsx";
import { PublicAccept } from "@/components/doc-forms.tsx";

export const metadata = { title: "Invoice", robots: { index: false } };

/** What the client sees: the invoice, the amount due and a PDF. Drafts are never shown. */
export default async function PublicInvoice({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const { token } = await params;
  const found = await invoiceByToken(token);
  if (!found) notFound();
  const { inv, settings } = found;
  return (
    <div className="public">
      <header className="l-nav">
        <strong>{settings.business_name}</strong>
        <div className="row">
          <a href={`/api/public-pdf/${token}`} className="btn btn-primary"><Icon name="download" size={16} /> Download PDF</a>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="public-wrap stack">
        {inv.kind === "estimate" ? (
          <div className="card card-pad row between" style={{ flexWrap: "wrap", gap: 12 }} aria-label="Estimate">
            <div><div className="faint">Estimate total</div><div style={{ fontSize: 28, fontWeight: 800 }}>{money(inv.totals.total, inv.currency)}</div></div>
            {inv.status === "sent" ? <div className="stack" style={{ gap: 6, justifyItems: "end" }}><span className="faint">Valid until {fmtDate(inv.due_date)}</span><PublicAccept token={token} /></div>
              : inv.status === "accepted" || inv.status === "converted" ? <span className="badge badge-ok"><Icon name="check" size={13} /> Accepted. Thank you!</span>
              : inv.status === "expired" ? <span className="faint">This estimate expired on {fmtDate(inv.due_date)}. Please ask for a new one.</span>
              : <span className="faint">This estimate is no longer open.</span>}
          </div>
        ) : inv.kind === "credit" ? (
          <div className="card card-pad"><strong>Credit note</strong> <span className="faint">for invoice {inv.related_label}: {money(inv.totals.total, inv.currency)} taken off what is owed.</span></div>
        ) : inv.status === "paid" ? (
          <div className="card card-pad row" style={{ gap: 12 }}><span className="badge badge-ok"><Icon name="check" size={13} /> Paid</span> Thank you! This invoice is paid in full.</div>
        ) : inv.status !== "void" ? (
          <div className="card card-pad row between" style={{ flexWrap: "wrap", gap: 12 }}>
            <div><div className="faint">Amount due</div><div style={{ fontSize: 28, fontWeight: 800 }}>{money(inv.balance, inv.currency)}</div></div>
            <div className="faint">Please pay using the details at the bottom of the invoice.</div>
          </div>
        ) : null}
        <InvoicePaper inv={inv} settings={settings} />
      </main>
    </div>
  );
}
