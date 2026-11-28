"use client";

import { useRouter } from "next/navigation";
import { Fragment, useActionState, useMemo, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import {
  clientAction,
  deleteDraftAction,
  expenseAction,
  paymentAction,
  saveDraftAction,
  sendAction,
  settingsAction,
  voidAction,
} from "@/app/actions.ts";
import { money, parseMoney, totals } from "@/lib/money.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");
type EditLine = { key: number; description: string; qty: string; unit: string; tax: string };

/** Draft editor: lines with live totals. The server checks everything again on save. */
export function InvoiceEditor({ id, clients, initial, currency: startCurrency, defaultTax, dueLabel = "Due date", lockCurrency = false }: {
  id: string;
  clients: { id: string; name: string; currency?: string | null }[];
  initial: { clientId: string; issue: string; due: string; notes: string; lines: { description: string; qty: number; unit_cents: number; tax_rate: number }[] };
  /** Credit notes keep the credited invoice's currency. */
  lockCurrency?: boolean;
  currency: string;
  defaultTax: number;
  dueLabel?: string;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState(initial.clientId);
  const [issue, setIssue] = useState(initial.issue);
  const [due, setDue] = useState(initial.due);
  const [notes, setNotes] = useState(initial.notes);
  const [currency, setCurrency] = useState(startCurrency);
  const shownCurrency = /^[A-Z]{3}$/.test(currency) ? currency : startCurrency;
  const [lines, setLines] = useState<EditLine[]>(initial.lines.map((l, i) => ({
    key: i, description: l.description, qty: String(l.qty), unit: (l.unit_cents / 100).toFixed(2), tax: String(l.tax_rate),
  })));
  const [msg, setMsg] = useState<{ error?: string; ok?: boolean } | null>(null);
  const [busy, start] = useTransition();
  const set = (k: number, patch: Partial<EditLine>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const live = useMemo(() => totals(lines.map((l) => ({
    description: l.description, qty: Number(l.qty) || 0, unit_cents: parseMoney(l.unit) ?? 0, tax_rate: Number(l.tax) || 0,
  }))), [lines]);
  const m = (c: number) => {
    try { return money(c, shownCurrency); } catch { return money(c, startCurrency); }
  };

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveDraftAction(id, {
        clientId, issue, due, notes, currency,
        lines: lines.map((l) => ({ description: l.description, qty: Number(l.qty), unit: l.unit, tax: Number(l.tax) })),
      });
      setMsg(r);
      router.refresh();
    });
  }

  return (
    <div className="card editor">
      <div className="grid cols-4" style={{ padding: 20 }}>
        <label className="field"><span className="label">Client</span>
          <select className="select" value={clientId} aria-label="Client" onChange={(e) => {
            setClientId(e.target.value);
            // A client with its own currency switches the invoice to it (still editable).
            const cur = clients.find((c) => c.id === e.target.value)?.currency;
            if (cur && !lockCurrency) setCurrency(cur);
          }}>
            <option value="">Choose a client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="field"><span className="label">Issue date</span>
          <input className="input" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} aria-label="Issue date" /></label>
        <label className="field"><span className="label">{dueLabel}</span>
          <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label={dueLabel} /></label>
        <label className="field"><span className="label">Currency</span>
          <input className="input mono" value={currency} maxLength={3} list="currencies" disabled={lockCurrency} aria-label="Currency"
            onChange={(e) => setCurrency(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} />
          <datalist id="currencies">{["USD", "EUR", "GBP", "INR", "CAD", "AUD", "SGD", "AED", "JPY", "CHF"].map((c) => <option key={c} value={c} />)}</datalist></label>
      </div>
      <div className="table-wrap">
        <table className="table lines">
          <thead><tr><th>Description</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 130 }}>Price</th><th style={{ width: 90 }}>Tax %</th><th style={{ width: 120, textAlign: "right" }}>Amount</th><th style={{ width: 44 }} /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.key}>
                <td><input className="input" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} aria-label={`Line ${i + 1} description`} maxLength={300} /></td>
                <td><input className="input" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} aria-label={`Line ${i + 1} quantity`} /></td>
                <td><input className="input" inputMode="decimal" value={l.unit} onChange={(e) => set(l.key, { unit: e.target.value })} aria-label={`Line ${i + 1} price`} /></td>
                <td><input className="input" inputMode="decimal" value={l.tax} onChange={(e) => set(l.key, { tax: e.target.value })} aria-label={`Line ${i + 1} tax`} /></td>
                <td className="num" style={{ textAlign: "right" }}>{m(Math.round((Number(l.qty) || 0) * (parseMoney(l.unit) ?? 0)))}</td>
                <td>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Icon name="x" size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row between" style={{ padding: "12px 20px", flexWrap: "wrap", alignItems: "flex-start", gap: 20 }}>
        <button type="button" className="btn btn-sm" onClick={() => setLines((ls) => [...ls, { key: Date.now(), description: "", qty: "1", unit: "0.00", tax: String(defaultTax) }])}>
          <Icon name="plus" size={14} /> Add line
        </button>
        <dl className="sum">
          <dt>Subtotal</dt><dd>{m(live.subtotal)}</dd>
          {live.byRate.map((r) => (<Fragment key={r.rate}><dt>Tax {r.rate}%</dt><dd>{m(r.tax)}</dd></Fragment>))}
          <dt className="total">Total</dt><dd className="total" aria-label="Invoice total">{m(live.total)}</dd>
        </dl>
      </div>
      <div style={{ padding: "0 20px 20px" }} className="stack">
        <label className="field"><span className="label">Note on the invoice</span>
          <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Thank you for your business!" maxLength={1000} /></label>
        {msg?.error && <p className="form-error" role="alert">{msg.error}</p>}
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button>
          {msg?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Saved</span>}
        </div>
      </div>
    </div>
  );
}

/** A labelled action (send, void, delete) with the server's answer shown. */
export function ActionButton({ id, kind, doc = "invoice" }: { id: string; kind: "send" | "void" | "delete"; doc?: "invoice" | "estimate" | "credit" }) {
  const fn = kind === "send" ? sendAction : kind === "void" ? voidAction : deleteDraftAction;
  const [state, action] = useActionState(fn, undefined);
  const name = doc === "credit" ? "credit note" : doc;
  const label = kind === "send" ? (doc === "credit" ? "Issue credit note" : "Mark as sent") : kind === "void" ? `Void ${name}` : "Delete draft";
  return (
    <form action={action} className="stack" style={{ gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className={`btn ${kind === "send" ? "btn-primary" : "btn-ghost btn-danger"}`} pending="…">
        {kind === "send" && <Icon name="mail" size={15} />} {label}
      </SubmitButton>
      {state?.error && <p className="form-error">{state.error}</p>}
    </form>
  );
}

export function PaymentForm({ id, balance, currency }: { id: string; balance: number; currency: string }) {
  const [state, action] = useActionState(paymentAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form action={action} className="stack" key={errKey(state) + balance}>
      <input type="hidden" name="id" value={id} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Amount ({currency})</span>
          <input className="input" name="amount" inputMode="decimal" required defaultValue={v.amount ?? (balance / 100).toFixed(2)} /></label>
        <label className="field"><span className="label">Paid on</span>
          <input className="input" type="date" name="date" required max={today} defaultValue={v.date ?? today} /></label>
      </div>
      <label className="field"><span className="label">Method</span>
        <select className="select" name="method" defaultValue={v.method ?? "Bank transfer"} aria-label="Method">
          {["Bank transfer", "Card", "Cash", "PayPal", "Other"].map((x) => <option key={x}>{x}</option>)}
        </select></label>
      <SubmitButton pending="Saving…"><Icon name="check" size={15} /> Record payment</SubmitButton>
    </form>
  );
}

export function ClientForm() {
  const [state, action] = useActionState(clientAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }}>Client added</p>}
      <label className="field"><span className="label">Company or person</span>
        <input className="input" name="clientName" required maxLength={80} defaultValue={v.clientName} /></label>
      <label className="field"><span className="label">Billing email</span>
        <input className="input" name="email" type="email" defaultValue={v.email} /></label>
      <label className="field"><span className="label">Address</span>
        <textarea className="textarea" name="address" rows={3} defaultValue={v.address} /></label>
      <label className="field"><span className="label">Currency (optional)</span>
        <input className="input mono" name="currency" maxLength={3} defaultValue={v.currency} placeholder="Business default" aria-label="Client currency" /></label>
      <SubmitButton pending="Saving…">Add client</SubmitButton>
    </form>
  );
}

export function ExpenseForm({ categories }: { categories: string[] }) {
  const [state, action] = useActionState(expenseAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }}>Expense added</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Date</span>
          <input className="input" type="date" name="date" required defaultValue={v.date ?? new Date().toISOString().slice(0, 10)} /></label>
        <label className="field"><span className="label">Amount</span>
          <input className="input" name="amount" inputMode="decimal" required defaultValue={v.amount} placeholder="45.00" /></label>
      </div>
      <label className="field"><span className="label">Paid to</span>
        <input className="input" name="vendor" required maxLength={80} defaultValue={v.vendor} placeholder="e.g. Figma" /></label>
      <label className="field"><span className="label">Category</span>
        <select className="select" name="category" defaultValue={v.category ?? "Software"} aria-label="Category">{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="field"><span className="label">Note</span>
        <input className="input" name="note" maxLength={200} defaultValue={v.note} /></label>
      <SubmitButton pending="Saving…">Add expense</SubmitButton>
    </form>
  );
}

export function SettingsForm({ s }: { s: Record<string, string | number> }) {
  const [state, action] = useActionState(settingsAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const d = (k: string) => v[k] ?? String(s[k] ?? "");
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Business name</span><input className="input" name="business_name" defaultValue={d("business_name")} maxLength={80} /></label>
        <label className="field"><span className="label">Billing email</span><input className="input" name="email" type="email" defaultValue={d("email")} /></label>
        <label className="field"><span className="label">Tax / VAT ID</span><input className="input" name="tax_id" defaultValue={d("tax_id")} maxLength={60} /></label>
        <label className="field"><span className="label">Currency code</span><input className="input" name="currency" defaultValue={d("currency")} maxLength={3} /></label>
        <label className="field"><span className="label">Default tax %</span><input className="input" name="default_tax" inputMode="decimal" defaultValue={d("default_tax")} /></label>
        <label className="field"><span className="label">Payment terms (days)</span><input className="input" name="terms_days" type="number" min={0} max={365} defaultValue={d("terms_days")} /></label>
        <label className="field"><span className="label">Invoice number prefix</span><input className="input" name="prefix" defaultValue={d("prefix")} maxLength={12} /></label>
      </div>
      <label className="field"><span className="label">Address</span><textarea className="textarea" name="address" rows={3} defaultValue={d("address")} /></label>
      <label className="field"><span className="label">How clients should pay (shown on every invoice)</span><textarea className="textarea" name="payment_details" rows={3} defaultValue={d("payment_details")} /></label>
      <div className="row">
        <SubmitButton pending="Saving…">Save settings</SubmitButton>
        {state?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Saved</span>}
      </div>
    </form>
  );
}
