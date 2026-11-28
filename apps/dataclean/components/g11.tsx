"use client";

import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { mapColumnsAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
export type MapRow = { out: string; from: string; note?: string };

/**
 * Manual column mapping (G11): one line per output column — its name, which column of the file fills it
 * (or an empty column, or leave it out) and its position. Applied as one "Map columns" step, so it can be undone.
 */
export function MappingForm({ id, rows, sources }: { id: string; rows: MapRow[]; sources: string[] }) {
  const [state, action] = useActionState<St, FormData>(mapColumnsAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={state?.error ? `e:${state.error}` : "map"}>
      <input type="hidden" name="id" value={id} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="table-wrap card">
        <table className="table map-table">
          <thead><tr><th style={{ width: 70 }}>Order</th><th>Output column</th><th>Filled from</th><th className="hide-sm">Example</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input className="input" type="number" name={`pos_${i}`} min={1} max={99} defaultValue={v[`pos_${i}`] ?? i + 1} aria-label={`Order of row ${i + 1}`} style={{ width: 62 }} /></td>
                <td><input className="input" name={`out_${i}`} maxLength={80} defaultValue={v[`out_${i}`] ?? r.out} aria-label={`Output name, row ${i + 1}`} /></td>
                <td>
                  <select className="select" name={`from_${i}`} defaultValue={v[`from_${i}`] ?? r.from} aria-label={`Source for row ${i + 1}`}>
                    <option value="__skip">Leave out</option>
                    <option value="__empty">New empty column</option>
                    <optgroup label="Columns in this file">
                      {sources.map((s) => <option key={s} value={s}>{s}</option>)}
                    </optgroup>
                  </select>
                </td>
                <td className="hide-sm faint ellipsis" style={{ maxWidth: 220 }}>{r.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton pending="Applying…">Apply mapping</SubmitButton>
        <span className="faint" style={{ fontSize: 12.5 }}>Added as one step in the recipe, so you can undo it.</span>
      </div>
    </form>
  );
}
