"use client";

import { startTransition, useActionState, useEffect, useId, useState, type ReactNode } from "react";
import { Icon } from "./icons.tsx";

export type BulkOp = { value: string; label: string; danger?: boolean };
export type BulkState = { ok?: boolean; message?: string; error?: string } | undefined;

/**
 * Bulk actions on a list (G2f). Row checkboxes (<BulkCheck form={id}>) join this form through the HTML `form` attribute,
 * so they can sit anywhere in an existing table or card list. Destructive operations ask for a second click.
 */
export function BulkBar({ id, noun, ops, action, children }: {
  id: string; noun: [string, string]; ops: BulkOp[]; action: (s: BulkState, fd: FormData) => Promise<BulkState>; children?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [op, setOp] = useState(ops[0]!.value);
  const [confirm, setConfirm] = useState(false);
  const labelId = useId();
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${id}"][name="ids"]`)];

  useEffect(() => {
    const update = () => { const all = boxes(); setCount(all.filter((b) => b.checked).length); setTotal(all.length); };
    document.addEventListener("change", update);
    update();
    return () => document.removeEventListener("change", update);
  });
  useEffect(() => {
    if (state?.ok) { for (const b of boxes()) b.checked = false; setCount(0); setConfirm(false); }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = ops.find((o) => o.value === op)!;
  const n = (x: number) => `${x} ${x === 1 ? noun[0] : noun[1]}`;
  return (
    <>
      <form id={id} aria-label={`Bulk actions on ${noun[1]}`} onSubmit={(e) => {
        e.preventDefault();
        if (chosen.danger && !confirm) { setConfirm(true); return; }
        const fd = new FormData(e.currentTarget); // includes every checked box that names this form
        startTransition(() => run(fd));
      }}>
        <div className={`bulk-bar ${count ? "on" : ""}`} role="region" aria-labelledby={labelId} hidden={!count && !state?.message && !state?.error}>
          <label className="row" style={{ gap: 6 }}>
            <input type="checkbox" aria-label={`Select all ${noun[1]}`} checked={count > 0 && count === total}
              onChange={(e) => { for (const b of boxes()) b.checked = e.target.checked; setCount(e.target.checked ? total : 0); setConfirm(false); }} />
            <strong id={labelId}>{count ? `${n(count)} selected` : "Bulk actions"}</strong>
          </label>
          {count > 0 && (
            <>
              <select className="select" name="op" value={op} aria-label="Bulk action" onChange={(e) => { setOp(e.target.value); setConfirm(false); }} style={{ height: 34, width: "auto" }}>
                {ops.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <button className={`btn btn-sm ${chosen.danger ? (confirm ? "btn-danger" : "") : "btn-primary"}`} disabled={pending}>
                {pending ? "Working…" : confirm ? `Confirm: ${chosen.label.toLowerCase()} (${n(count)})` : "Apply"}
              </button>
              {confirm && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(false)}>Cancel</button>}
            </>
          )}
          {state?.message && <span className="faint" role="status"><Icon name="check" size={13} /> {state.message}</span>}
          {state?.error && <span className="form-error" role="alert" style={{ padding: "4px 8px" }}>{state.error}</span>}
        </div>
      </form>
      {children}
    </>
  );
}

/** One row's checkbox. Put it outside any link in the row (a click inside a link would open the link). */
export function BulkCheck({ form, id, label }: { form: string; id: string; label: string }) {
  return <input type="checkbox" className="bulk-check" form={form} name="ids" value={id} aria-label={`Select ${label}`} />;
}
