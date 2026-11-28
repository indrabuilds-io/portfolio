"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { lineBatchAction, saveCountAction } from "@/app/actions.ts";

type Line = { product_id: string; name: string; sku: string; ledger: number; counted: number | null };

/** Enter what is on the shelf. Blank = not counted. Save as you go, then apply. */
export function CountSheet({ countId, lines, open }: { countId: string; lines: Line[]; open: boolean }) {
  const [state, action] = useActionState(saveCountAction, undefined);
  const [showLedger, setShowLedger] = useState(false);
  return (
    <form action={action} className="stack" aria-label="Count sheet">
      <input type="hidden" name="countId" value={countId} />
      <label className="row faint" style={{ gap: 6, fontSize: 13 }}>
        <input type="checkbox" checked={showLedger} onChange={(e) => setShowLedger(e.target.checked)} />
        Show what the system expects (counting blind is more accurate)
      </label>
      <div className="table-wrap card">
        <table className="table">
          <thead><tr><th>Product</th>{showLedger && <th className="num">Expected</th>}<th style={{ width: 140 }}>Counted</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.product_id}>
                <td><strong>{l.name}</strong><div className="faint mono">{l.sku}</div></td>
                {showLedger && <td className="num muted">{l.ledger}</td>}
                <td><input className="input" name={`c_${l.product_id}`} inputMode="numeric" defaultValue={l.counted ?? ""} disabled={!open}
                  aria-label={`Counted ${l.name}`} style={{ height: 36 }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && state.values?.applied !== undefined && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> Applied: {state.values.applied} product{state.values.applied === "1" ? "" : "s"} corrected</p>}
      {state?.ok && state.values?.applied === undefined && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> Saved</p>}
      {open && (
        <div className="row" style={{ gap: 8 }}>
          <SubmitButton className="btn" pending="Saving…">Save counts</SubmitButton>
          <button className="btn btn-primary" name="apply" value="1"
            onClick={(e) => { if (!confirm("Apply the differences as stock adjustments?")) e.preventDefault(); }}>Apply differences</button>
        </div>
      )}
    </form>
  );
}

export function LotForm({ orderId, productId, code, expires, name }: { orderId: string; productId: string; code: string; expires: string | null; name: string }) {
  const [state, action] = useActionState(lineBatchAction, undefined);
  return (
    <form action={action} className="row lot-form" style={{ gap: 4 }} aria-label={`Lot for ${name}`}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="product" value={productId} />
      <input className="input" name="code" defaultValue={state?.values?.code ?? code} placeholder="Lot code" aria-label={`Lot code for ${name}`} maxLength={40} />
      <input className="input" type="date" name="expires" defaultValue={state?.values?.expires ?? expires ?? ""} aria-label={`Expiry for ${name}`} />
      <SubmitButton className="btn btn-sm" pending="…">Save</SubmitButton>
      {state?.error && <span className="form-error" style={{ width: "100%" }}>{state.error}</span>}
      {state?.ok && <span className="badge badge-ok"><Icon name="check" size={11} /></span>}
    </form>
  );
}
