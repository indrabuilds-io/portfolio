import { Fragment } from "react";
import type { Invoice, Settings } from "@/lib/invoices.ts";
import { lineAmount, money } from "@/lib/money.ts";
import { StatusBadge, fmtDate } from "./bits.tsx";
import { KIND_TITLE } from "@/lib/documents.ts";

/** The invoice as a printable "sheet of paper" (used in the app and on the client's link). */
export function InvoicePaper({ inv, settings }: { inv: Invoice; settings: Settings }) {
  const m = (c: number) => money(c, inv.currency);
  return (
    <article className="card paper" aria-label={`${KIND_TITLE[inv.kind].toLowerCase()} ${inv.label}`}>
      <header className="paper-head">
        <div>
          <h2 style={{ fontSize: 20 }}>{settings.business_name}</h2>
          <p className="faint pre">{[settings.address, settings.email, settings.tax_id && `Tax ID: ${settings.tax_id}`].filter(Boolean).join("\n")}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="paper-title">{KIND_TITLE[inv.kind]}</div>
          <div className="mono" style={{ fontWeight: 700 }}>{inv.label}</div>
          <div style={{ marginTop: 6 }}><StatusBadge status={inv.status} /></div>
        </div>
      </header>
      <div className="paper-meta">
        <div>
          <div className="label">Bill to</div>
          <strong>{inv.client_name ?? "—"}</strong>
          <p className="faint pre">{[inv.client_address, inv.client_email].filter(Boolean).join("\n")}</p>
        </div>
        <dl className="sum" style={{ minWidth: 220 }}>
          <dt>Issue date</dt><dd>{fmtDate(inv.issue_date)}</dd>
          {inv.kind === "estimate" ? <><dt>Valid until</dt><dd>{fmtDate(inv.due_date)}</dd><dt className="total">Total</dt><dd className="total">{m(inv.totals.total)}</dd></>
            : inv.kind === "credit" ? <><dt>Credits invoice</dt><dd className="mono">{inv.related_label ?? "—"}</dd><dt className="total">Credit total</dt><dd className="total">{m(inv.totals.total)}</dd></>
            : <><dt>Due date</dt><dd>{fmtDate(inv.due_date)}</dd><dt className="total">Amount due</dt><dd className="total">{m(inv.balance)}</dd></>}
        </dl>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Description</th><th style={{ textAlign: "right" }}>Qty</th><th style={{ textAlign: "right" }}>Price</th><th className="hide-sm" style={{ textAlign: "right" }}>Tax</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td className="num" style={{ textAlign: "right" }}>{l.qty}</td>
                <td className="num" style={{ textAlign: "right" }}>{m(l.unit_cents)}</td>
                <td className="num hide-sm muted" style={{ textAlign: "right" }}>{l.tax_rate}%</td>
                <td className="num" style={{ textAlign: "right" }}>{m(lineAmount(l))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ justifyContent: "flex-end", padding: "14px 24px" }}>
        <dl className="sum" style={{ minWidth: 240 }}>
          <dt>Subtotal</dt><dd>{m(inv.totals.subtotal)}</dd>
          {inv.totals.byRate.map((r) => <Fragment key={r.rate}><dt>Tax {r.rate}%</dt><dd>{m(r.tax)}</dd></Fragment>)}
          <dt className="total">Total</dt><dd className="total">{m(inv.totals.total)}</dd>
          {inv.paid > 0 && <><dt>Paid</dt><dd>−{m(inv.paid)}</dd></>}
          {inv.credits.map((c) => <Fragment key={c.id}><dt>Credit {c.label}</dt><dd>−{m(c.total)}</dd></Fragment>)}
          {(inv.paid > 0 || inv.credited > 0) && <><dt className="total">Balance due</dt><dd className="total">{m(inv.balance)}</dd></>}
        </dl>
      </div>
      {((settings.payment_details && inv.kind === "invoice") || inv.notes) && (
        <footer className="paper-foot">
          {settings.payment_details && inv.kind === "invoice" && <div><div className="label">How to pay</div><p className="pre">{settings.payment_details}</p></div>}
          {inv.notes && <p className="muted pre">{inv.notes}</p>}
        </footer>
      )}
    </article>
  );
}
