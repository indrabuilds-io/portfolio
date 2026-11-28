"use client";

import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { bankLineAction, importStatementAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;

export function StatementUpload({ currency }: { currency: string }) {
  const [state, action] = useActionState<St, FormData>(importStatementAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && (
        <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}>
          <Icon name="check" size={13} /> {v.added} new line{v.added === "1" ? "" : "s"} added
          {v.duplicates !== "0" && ` · ${v.duplicates} already imported`}{v.skipped !== "0" && ` · ${v.skipped} could not be read`}
        </p>
      )}
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <input className="input" type="file" name="file" accept=".csv,.txt" required aria-label="Bank statement CSV" style={{ flex: 1, minWidth: 220 }} />
        <input className="input mono" name="currency" defaultValue={v.currency ?? currency} maxLength={3} aria-label="Account currency" style={{ width: 76 }} />
        <select className="select" name="order" defaultValue={v.order ?? "dmy"} aria-label="Date order" style={{ width: "auto" }}>
          <option value="dmy">Dates day first</option>
          <option value="mdy">Dates month first</option>
        </select>
        <SubmitButton pending="Reading…">Import</SubmitButton>
      </div>
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Columns are found by name (Date, Description, Amount or Paid in). Only money coming in is kept; lines already imported are skipped.</p>
    </form>
  );
}

type Sug = { kind: "payment"; paymentId: string; label: string; why: string } | { kind: "invoice"; invoiceId: string; label: string; why: string };

/** The choices for one open statement line. Every change is a person's decision; nothing is matched automatically. */
export function LineChoices({ line, suggestions, status, label }: { line: string; suggestions: Sug[]; status: string; label: string }) {
  const [state, action] = useActionState<St, FormData>(bankLineAction, undefined);
  return (
    <div className="stack" style={{ gap: 6 }}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {status === "open" ? (
        <>
          {suggestions.length === 0 && <span className="faint">No match found. Record it from the invoice, or ignore it.</span>}
          {suggestions.map((s, i) => (
            <form key={i} action={action} className="row" style={{ gap: 6, alignItems: "flex-start" }}>
              <input type="hidden" name="line" value={line} />
              <input type="hidden" name="do" value={s.kind === "payment" ? "match" : "record"} />
              <input type="hidden" name={s.kind === "payment" ? "payment" : "invoice"} value={s.kind === "payment" ? s.paymentId : s.invoiceId} />
              <SubmitButton className={`btn btn-sm${i === 0 ? " btn-primary" : ""}`} pending="Saving…">
                {s.kind === "payment" ? `Match payment on ${s.label}` : `Record on ${s.label}`}
              </SubmitButton>
              <span className="faint" style={{ fontSize: 12.5 }}>{s.why}</span>
            </form>
          ))}
          <form action={action}>
            <input type="hidden" name="line" value={line} />
            <input type="hidden" name="do" value="ignore" />
            <button className="btn btn-ghost btn-sm" aria-label={`Not a client payment: ${label}`}>Not a client payment</button>
          </form>
        </>
      ) : (
        <form action={action}>
          <input type="hidden" name="line" value={line} />
          <input type="hidden" name="do" value="reopen" />
          <button className="btn btn-ghost btn-sm" aria-label={`Undo: ${label}`}>Undo</button>
        </form>
      )}
    </div>
  );
}
