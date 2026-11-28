"use client";

import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { readBillAction } from "@/app/actions.ts";
import { money } from "@/lib/money.ts";
import { SmartExpenseForm } from "./doc-forms.tsx";

/**
 * G12c "Read a bill": upload a supplier's invoice, see what was read and why, then the usual expense form
 * opens filled in. Nothing is saved until "Add expense". Without a reading, the empty form is shown as before.
 */
export function BillReader({ categories, history }: { categories: string[]; history: { vendor: string; category: string }[] }) {
  const [state, action] = useActionState(readBillAction, undefined);
  const b = state && "bill" in state ? state.bill : undefined;
  const same = !!b && (!b.currency || b.currency === b.businessCurrency);
  const initial = b ? {
    vendor: b.vendor,
    date: b.date ?? undefined,
    amount: same && b.total !== null ? (b.total / 100).toFixed(2) : undefined,
    note: [b.number && `Bill ${b.number}`, b.tax !== null && b.currency && `tax ${money(b.tax, b.currency)}`, !same && b.total !== null && b.currency && `billed ${money(b.total, b.currency)}`]
      .filter(Boolean).join(", ").slice(0, 200),
  } : undefined;
  return (
    <div className="stack">
      <form action={action} className="stack" style={{ gap: 6 }} aria-label="Read a bill">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <input className="input" type="file" name="bill" accept=".pdf,.txt" required aria-label="Bill file" style={{ flex: 1, minWidth: 200 }} />
          <select className="select" name="order" defaultValue="dmy" aria-label="Bill date order" style={{ width: "auto" }}>
            <option value="dmy">Day first</option>
            <option value="mdy">Month first</option>
          </select>
          <SubmitButton className="btn" pending="Reading…"><Icon name="sparkles" size={14} /> Read a bill</SubmitButton>
        </div>
        {state && "error" in state && state.error && <p className="form-error" role="alert">{state.error}</p>}
      </form>
      {b && (
        <div className="card card-pad stack" style={{ gap: 6, background: "var(--surface-2)" }} role="status" aria-label="What was read">
          <p style={{ margin: 0 }}><strong>{b.source === "ai" ? "Read by Claude" : "Read by the built-in reader"}</strong> <span className="faint">· the file is not kept</span></p>
          <p className="faint" style={{ margin: 0, fontSize: 13 }}>
            {[b.vendor && `Vendor: ${b.vendor}`, b.number && `Bill no. ${b.number}`, b.date && `Date: ${b.date}`,
              b.total !== null && `Total: ${b.currency ? money(b.total, b.currency) : (b.total / 100).toFixed(2)}`, b.tax !== null && b.currency && `Tax: ${money(b.tax, b.currency)}`]
              .filter(Boolean).join(" · ") || "Nothing could be read."}
          </p>
          {b.missing.length > 0 && <p className="late-text" style={{ margin: 0, fontSize: 13 }}>Not found: {b.missing.join(", ")}. Fill these in below.</p>}
          {b.warnings.map((w) => <p key={w} className="late-text" style={{ margin: 0, fontSize: 13 }}>{w}</p>)}
          <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>{b.note}</p>
        </div>
      )}
      <SmartExpenseForm key={state && "n" in state ? state.n : "empty"} categories={categories} history={history} initial={initial} />
    </div>
  );
}
