"use client";

import { useActionState, useMemo, useState } from "react";
import { SubmitButton, useResetKey } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { receiptAction, saveTemplateAction } from "@/app/actions.ts";
import { allocatePayment, money, parseMoney } from "@/lib/money.ts";
import { fmtDate } from "./bits.tsx";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;

export function SaveTemplateForm({ id }: { id: string }) {
  const [state, action] = useActionState<St, FormData>(saveTemplateAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 6 }} key={state?.ok ? "saved" : state?.error ?? "t"}>
      <input type="hidden" name="id" value={id} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="row" style={{ gap: 6 }}>
        <input className="input" name="templateName" required maxLength={60} defaultValue={state?.values?.templateName} placeholder="e.g. Monthly retainer" aria-label="Template name" />
        <SubmitButton className="btn btn-sm" pending="Saving…">Save as template</SubmitButton>
      </div>
      {state?.ok && <span className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={13} /> Template saved</span>}
    </form>
  );
}

type Open = { id: string; label: string; due_date: string; number: number; balance: number };

/**
 * One payment (e.g. a single bank transfer) spread over several of a client's open invoices (G12a).
 * "Split" fills the oldest due first; every amount can be changed before saving; the parts must add up.
 */
export function ReceiptForm(props: { clientId: string; byCurrency: Record<string, Open[]>; today: string }) {
  const [state, action] = useActionState<St, FormData>(receiptAction, undefined);
  // After a successful save the fields start empty again (a new key remounts them); errors keep what was typed.
  const k = useResetKey(state?.ok ? state : null);
  return <ReceiptFields key={k} {...props} state={state} action={action} />;
}

function ReceiptFields({ clientId, byCurrency, today, state, action }: { clientId: string; byCurrency: Record<string, Open[]>; today: string; state: St; action: (fd: FormData) => void }) {
  const currencies = Object.keys(byCurrency);
  const [currency, setCurrency] = useState(currencies[0] ?? "");
  const [amount, setAmount] = useState("");
  const [parts, setParts] = useState<Record<string, string>>({});
  // Listed oldest due first, the same order the split uses.
  const open = useMemo(() => [...(byCurrency[currency] ?? [])].sort((a, b) => a.due_date.localeCompare(b.due_date) || a.number - b.number), [byCurrency, currency]);
  const m = (c: number) => money(c, currency || "USD");
  const total = parseMoney(amount) ?? 0;
  const assigned = useMemo(() => open.reduce((a, i) => a + (parseMoney(parts[i.id] ?? "") ?? 0), 0), [open, parts]);
  const split = () => {
    const r = allocatePayment(total, open);
    setParts(Object.fromEntries(open.map((i) => [i.id, ((r.parts.find((p) => p.id === i.id)?.amount ?? 0) / 100).toFixed(2)])));
  };
  if (!currencies.length) return <p className="faint">No open invoices for this client.</p>;
  return (
    <form action={action} className="stack">
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="currency" value={currency} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }} role="status"><Icon name="check" size={13} /> Payment recorded on {state.values?.count} invoices</p>}
      <div className="grid cols-2">
        {currencies.length > 1 && (
          <label className="field"><span className="label">Currency</span>
            <select className="select" value={currency} onChange={(e) => { setCurrency(e.target.value); setParts({}); }} aria-label="Payment currency">
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select></label>
        )}
        <label className="field"><span className="label">Amount received ({currency})</span>
          <input className="input" name="amount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount received" /></label>
        <label className="field"><span className="label">Date</span>
          <input className="input" type="date" name="date" required defaultValue={today} max={today} aria-label="Payment date" /></label>
        <label className="field"><span className="label">Method</span>
          <input className="input" name="method" defaultValue="Bank transfer" maxLength={40} aria-label="Payment method" /></label>
      </div>
      <button type="button" className="btn btn-sm" onClick={split} disabled={!total} style={{ justifySelf: "start" }}>Split oldest first</button>
      <table className="table" aria-label="Split across invoices">
        <thead><tr><th>Invoice</th><th>Due</th><th className="num">Owed</th><th style={{ width: 130 }}>This payment</th></tr></thead>
        <tbody>
          {open.map((i) => (
            <tr key={i.id}>
              <td className="mono">{i.label}<input type="hidden" name="invoice" value={i.id} /></td>
              <td className="muted">{fmtDate(i.due_date)}</td>
              <td className="num">{m(i.balance)}</td>
              <td><input className="input" inputMode="decimal" name={`part_${i.id}`} value={parts[i.id] ?? ""} placeholder="0.00"
                onChange={(e) => setParts((p) => ({ ...p, [i.id]: e.target.value }))} aria-label={`Amount for ${i.label}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={assigned === total && total > 0 ? "faint" : "late-text"} style={{ margin: 0 }} aria-live="polite">
        {m(assigned)} of {m(total)} assigned{total > assigned && assigned > 0 ? ` · ${m(total - assigned)} left` : ""}
      </p>
      <SubmitButton pending="Saving…">Record payment</SubmitButton>
    </form>
  );
}
