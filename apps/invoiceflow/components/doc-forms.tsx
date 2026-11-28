"use client";

import { useActionState, useEffect, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { estimateDecisionAction, expenseAction, newCreditAction, publicAcceptAction, scheduleAction } from "@/app/actions.ts";
import { EVERY, EVERY_LABEL, suggestCategory } from "@/lib/documents.ts";

export function EstimateDecision({ id, status }: { id: string; status: string }) {
  const [state, action, busy] = useActionState(estimateDecisionAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-primary" name="intent" value="convert" disabled={busy}><Icon name="file" size={15} /> Turn into an invoice</button>
      <div className="row" style={{ gap: 6 }}>
        {status !== "accepted" && <button className="btn btn-sm" name="intent" value="accept" disabled={busy}><Icon name="check" size={14} /> Mark accepted</button>}
        {status !== "declined" && <button className="btn btn-sm btn-ghost" name="intent" value="decline" disabled={busy}>Mark declined</button>}
      </div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
    </form>
  );
}

export function PublicAccept({ token }: { token: string }) {
  const [state, action] = useActionState(publicAcceptAction, undefined);
  if (state?.ok) return <p className="badge badge-ok" role="status"><Icon name="check" size={13} /> Accepted. Thank you!</p>;
  return (
    <form action={action} className="stack" style={{ gap: 6 }}>
      <input type="hidden" name="token" value={token} />
      <SubmitButton pending="Accepting…"><Icon name="check" size={15} /> Accept estimate</SubmitButton>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
    </form>
  );
}

export function NewCreditButton({ id }: { id: string }) {
  const [state, action] = useActionState(newCreditAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="btn btn-sm" pending="…"><Icon name="x" size={14} /> Issue a credit note</SubmitButton>
      {state?.error && <p className="form-error">{state.error}</p>}
    </form>
  );
}

export function ScheduleForm({ id, suggested }: { id: string; suggested: string }) {
  const [state, action] = useActionState(scheduleAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} aria-label="Make recurring">
      <input type="hidden" name="id" value={id} />
      <div className="grid cols-2">
        <label className="field"><span className="label">Repeat</span>
          <select className="select" name="every" defaultValue={state?.values?.every ?? "1"} aria-label="Repeat">
            {EVERY.map((n) => <option key={n} value={n}>{EVERY_LABEL[n]}</option>)}
          </select></label>
        <label className="field"><span className="label">First repeat on</span>
          <input className="input" type="date" name="start" defaultValue={state?.values?.start ?? suggested} aria-label="First repeat on" /></label>
      </div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <SubmitButton className="btn btn-sm" pending="Saving…"><Icon name="clock" size={14} /> Make recurring</SubmitButton>
      <p className="faint" style={{ fontSize: 12, margin: 0 }}>A draft copy is made on each date. You check it and send it.</p>
    </form>
  );
}

/** Expense form with a suggested category from your own past expenses (or the vendor's name). You can always change it. */
export function SmartExpenseForm({ categories, history, initial }: { categories: string[]; history: { vendor: string; category: string }[]; initial?: { date?: string; amount?: string; vendor?: string; note?: string } }) {
  const [state, action] = useActionState(expenseAction, undefined);
  const [vendor, setVendor] = useState(initial?.vendor ?? "");
  const [category, setCategory] = useState("Other");
  const [chosen, setChosen] = useState(false);
  const sug = suggestCategory(vendor, history, categories);
  useEffect(() => {
    if (!chosen && sug) setCategory(sug.category);
  }, [sug?.category, chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state?.ok) { setVendor(""); setCategory("Other"); setChosen(false); }
  }, [state]);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack">
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }}>Expense added</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Date</span>
          <input className="input" type="date" name="date" required defaultValue={v.date ?? initial?.date ?? new Date().toISOString().slice(0, 10)} aria-label="Expense date" /></label>
        <label className="field"><span className="label">Amount</span>
          <input className="input" name="amount" inputMode="decimal" required defaultValue={v.amount ?? initial?.amount} placeholder="45.00" aria-label="Expense amount" /></label>
      </div>
      <label className="field"><span className="label">Paid to</span>
        <input className="input" name="vendor" required maxLength={80} value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="e.g. Figma" /></label>
      <label className="field"><span className="label">Category</span>
        <select className="select" name="category" value={category} onChange={(e) => { setCategory(e.target.value); setChosen(true); }} aria-label="Category">
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select></label>
      {sug && <p className="faint suggest" role="status"><Icon name="bolt" size={12} /> {chosen && sug.category !== category ? `Suggested ${sug.category}: ` : "Suggested: "}{sug.why}</p>}
      <label className="field"><span className="label">Note</span>
        <input className="input" name="note" maxLength={200} defaultValue={v.note ?? initial?.note} aria-label="Expense note" /></label>
      <SubmitButton pending="Saving…">Add expense</SubmitButton>
    </form>
  );
}
