"use client";

import { useRouter } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { saveRecipeAction, uploadAction, uploadPartAction } from "@/app/actions.ts";
import { CHUNK_BYTES, MAX_UPLOAD_BYTES, partsFor } from "@/lib/g11-rules.ts";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import type { Step } from "@/lib/clean.ts";

export function UploadBox() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const [progress, setProgress] = useState("");

  /** Small files go in one request; bigger ones in 1 MB parts (G11), with progress, and one retry per part. */
  async function sendInParts(f: File): Promise<{ error?: string; id?: string }> {
    const total = partsFor(f.size);
    const uploadId = crypto.randomUUID();
    for (let i = 0; i < total; i++) {
      setProgress(`Uploading part ${i + 1} of ${total}`);
      const fd = new FormData();
      fd.set("uploadId", uploadId);
      fd.set("idx", String(i));
      fd.set("total", String(total));
      fd.set("name", f.name);
      fd.set("part", f.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES));
      let r = await uploadPartAction(fd).catch(() => null);
      if (!r) r = await uploadPartAction(fd).catch(() => ({ error: "Upload failed. Please try again." }));
      if (r.error || r.id) return r;
    }
    return { error: "Upload did not finish. Please try again." };
  }

  function send(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) return setError(`Files can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
    setError("");
    start(async () => {
      let r: { error?: string; id?: string };
      if (f.size > CHUNK_BYTES) r = await sendInParts(f);
      else {
        const fd = new FormData();
        fd.set("file", f);
        r = await uploadAction(fd).catch(() => ({ error: "Upload failed. Please try again." }));
      }
      setProgress("");
      if (input.current) input.current.value = "";
      if (r.error) return setError(r.error);
      if (r.id) router.push(`/app/d/${r.id}`);
    });
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="dropzone big" data-over={over}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
        <span className="drop-icon"><Icon name="upload" size={26} /></span>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{busy ? progress || "Reading your file…" : "Drop a CSV or Excel file"}</div>
          <div className="faint" aria-live="polite">.csv, .tsv or .xlsx · up to {MAX_UPLOAD_BYTES / 1024 / 1024} MB and 100,000 rows (big files go up in parts) · commas, semicolons and tabs are detected</div>
        </div>
        <input ref={input} id="file" type="file" accept=".csv,.tsv,.txt,.xlsx" className="sr-only" onChange={(e) => send(e.target.files?.[0])} />
        <label htmlFor="file" className="btn btn-primary"><Icon name="plus" /> Choose a file</label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/** Saves the current steps as a recipe for other datasets. */
export function SaveRecipeForm({ id }: { id: string }) {
  const [state, action] = useActionState(saveRecipeAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      <input type="hidden" name="id" value={id} />
      <input className="input" name="recipeName" placeholder="Recipe name" aria-label="Recipe name" maxLength={80} required
        defaultValue={state?.values?.recipeName ?? ""} key={state?.ok ? "saved" : "edit"} style={{ flex: 1, minWidth: 140, height: 34 }} />
      <SubmitButton className="btn btn-sm" pending="Saving…">Save recipe</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
      {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={11} /> Saved</span>}
    </form>
  );
}

const OPS: { op: Step["op"]; label: string; needs: ("col" | "allcols" | "mode" | "order" | "decimal" | "value" | "find" | "to" | "rule")[] }[] = [
  { op: "trim", label: "Trim spaces", needs: ["allcols"] },
  { op: "case", label: "Change capitals", needs: ["col", "mode"] },
  { op: "date", label: "Standardise dates", needs: ["col", "order"] },
  { op: "number", label: "Clean numbers", needs: ["col", "decimal"] },
  { op: "excel_date", label: "Excel date numbers → dates", needs: ["col"] },
  { op: "fill", label: "Fill empty cells", needs: ["col", "value"] },
  { op: "replace", label: "Find and replace", needs: ["col", "find", "to"] },
  { op: "rename", label: "Rename column", needs: ["col", "to"] },
  { op: "drop_col", label: "Remove column", needs: ["col"] },
  { op: "dedupe", label: "Remove duplicates by column", needs: ["col"] },
  { op: "rule", label: "Add a check", needs: ["col", "rule"] },
  { op: "drop_empty_rows", label: "Remove empty rows", needs: [] },
  { op: "drop_invalid", label: "Remove rows that fail checks", needs: [] },
];

/** Builds any step by hand. Like every fix, it opens a preview first. */
export function StepBuilder({ id, columns }: { id: string; columns: string[] }) {
  const router = useRouter();
  const [op, setOp] = useState<Step["op"]>("case");
  const [f, setF] = useState<Record<string, string>>({ col: columns[0] ?? "", mode: "title", order: "dmy", decimal: "dot", rule: "required", value: "", find: "", to: "" });
  const [busy, start] = useTransition();
  const needs = OPS.find((o) => o.op === op)!.needs;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  function build(): Step {
    switch (op) {
      case "trim": return { op, col: f.col === "*" ? null : f.col! };
      case "case": return { op, col: f.col!, mode: f.mode as "lower" };
      case "date": return { op, col: f.col!, order: f.order as "dmy" };
      case "number": return { op, col: f.col!, decimal: f.decimal as "dot" };
      case "excel_date": case "drop_col": return { op, col: f.col! };
      case "fill": return { op, col: f.col!, value: f.value! };
      case "replace": return { op, col: f.col!, find: f.find!, replace: f.to! };
      case "rename": return { op, col: f.col!, to: f.to! };
      case "dedupe": return { op, cols: [f.col!] };
      case "rule": return { op, col: f.col!, rule: f.rule as "email" };
      default: return { op } as Step;
    }
  }

  return (
    <form className="stack" style={{ gap: 8 }} onSubmit={(e) => {
      e.preventDefault();
      start(() => router.push(`/app/d/${id}?preview=${encodeURIComponent(JSON.stringify(build()))}`));
    }}>
      <select className="select" value={op} onChange={(e) => setOp(e.target.value as Step["op"])} aria-label="Kind of step">
        {OPS.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
      </select>
      {(needs.includes("col") || needs.includes("allcols")) && (
        <select className="select" value={f.col} onChange={set("col")} aria-label="Column">
          {needs.includes("allcols") && <option value="*">Every column</option>}
          {columns.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      )}
      {needs.includes("mode") && (
        <select className="select" value={f.mode} onChange={set("mode")} aria-label="Capitals">
          <option value="title">Title Case</option><option value="lower">lowercase</option><option value="upper">UPPERCASE</option>
        </select>
      )}
      {needs.includes("order") && (
        <select className="select" value={f.order} onChange={set("order")} aria-label="Date order">
          <option value="dmy">Day first (31/12/2025)</option><option value="mdy">Month first (12/31/2025)</option><option value="ymd">Year first</option>
        </select>
      )}
      {needs.includes("decimal") && (
        <select className="select" value={f.decimal} onChange={set("decimal")} aria-label="Decimal mark">
          <option value="dot">1,234.56 (dot decimals)</option><option value="comma">1.234,56 (comma decimals)</option>
        </select>
      )}
      {needs.includes("rule") && (
        <select className="select" value={f.rule} onChange={set("rule")} aria-label="Check">
          <option value="required">Must not be empty</option><option value="email">Must be an email</option><option value="number">Must be a number</option>
          <option value="date">Must be a YYYY-MM-DD date</option><option value="unique">Must be unique</option>
        </select>
      )}
      {needs.includes("value") && <input className="input" value={f.value} onChange={set("value")} placeholder="Fill with…" aria-label="Fill value" maxLength={200} required />}
      {needs.includes("find") && <input className="input" value={f.find} onChange={set("find")} placeholder="Find" aria-label="Find" maxLength={200} required />}
      {needs.includes("to") && <input className="input" value={f.to} onChange={set("to")} placeholder={op === "rename" ? "New name" : "Replace with"} aria-label={op === "rename" ? "New column name" : "Replace with"} maxLength={op === "rename" ? 80 : 200} required={op === "rename"} />}
      <button className="btn" disabled={busy}><Icon name="eye" size={15} /> Preview step</button>
    </form>
  );
}
