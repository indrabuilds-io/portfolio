"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { instantiateGroup, PATTERNS, reorder } from "@/lib/g14-rules.ts";
import { GroupList } from "./g14.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { improveQuestionAction, publicSubmitAction, saveDesignAction, saveGroupAction, statusAction, type PublicState } from "@/app/actions.ts";
import { improveQuestion, type Improvement } from "@/lib/generate.ts";
import {
  FIELD_TYPES, OP_LABEL, TYPE_INFO, describeCondition, looseAnswers, opsFor, pagesOf, visibleIds,
  type Answers, type Condition, type Field, type FieldType,
} from "@/lib/fields.ts";
import { FieldView } from "./render.tsx";

type Design = { title: string; description: string; thankYou: string; fields: Field[] };
const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const TYPE_ICON: Record<FieldType, Parameters<typeof Icon>[0]["name"]> = {
  short: "file", long: "chat", email: "mail", number: "tag", choice: "check", multi: "list", rating: "star", date: "clock", yesno: "bolt", file: "upload", page: "grid",
};

/** A sensible first rule for a question: the first option, or "at least 3". */
function defaultCondition(src: Field): Condition {
  const op = opsFor(src.type)[0]!;
  const value = op === "gte" || op === "lte" ? (src.type === "rating" ? "3" : "1") : op === "answered" || op === "empty" ? "" : (src.type === "yesno" ? "Yes" : src.options.find(Boolean) ?? "");
  return { field: src.id, op, value };
}

/** "Show only if …" editor for one question or page. Only questions above it can be used. */
function RuleEditor({ field: f, n, earlier, onChange }: { field: Field; n: string; earlier: Field[]; onChange: (c: Condition | null) => void }) {
  if (!earlier.length) return null;
  const c = f.showIf ?? null;
  const src = c ? earlier.find((x) => x.id === c.field) : undefined;
  const opts = src ? (src.type === "yesno" ? ["Yes", "No"] : src.options.filter(Boolean)) : [];
  return (
    <div className="rule">
      <label className="toggle">
        <input type="checkbox" checked={!!c} aria-label={`${n} show only if`} onChange={(e) => onChange(e.target.checked ? defaultCondition(earlier.at(-1)!) : null)} />
        <span className="toggle-ui" aria-hidden="true" /> Show only if…
      </label>
      {c && (
        <div className="rule-row">
          <select className="select input-sm" value={c.field} aria-label={`${n} rule question`}
            onChange={(e) => onChange(defaultCondition(earlier.find((x) => x.id === e.target.value)!))}>
            {!src && <option value={c.field}>(a question that was moved or deleted)</option>}
            {earlier.map((x) => <option key={x.id} value={x.id}>{x.label || "Untitled question"}</option>)}
          </select>
          {src && (
            <select className="select input-sm" value={c.op} aria-label={`${n} rule`}
              onChange={(e) => { const op = e.target.value as Condition["op"]; onChange({ ...c, op, value: op === "answered" || op === "empty" ? "" : c.value || defaultCondition(src).value }); }}>
              {opsFor(src.type).map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
            </select>
          )}
          {src && (c.op === "is" || c.op === "is_not" || c.op === "includes") && (
            <select className="select input-sm" value={c.value} aria-label={`${n} rule value`} onChange={(e) => onChange({ ...c, value: e.target.value })}>
              {opts.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          )}
          {src && (c.op === "gte" || c.op === "lte") && (
            <input className="input input-sm" type="number" value={c.value} aria-label={`${n} rule value`} style={{ width: 90 }}
              onChange={(e) => onChange({ ...c, value: e.target.value })} />
          )}
        </div>
      )}
    </div>
  );
}

/** The form builder: edit on the left, live preview on the right. Saves the whole design at once. */
/** "Suggest better wording" for one question: built-in at once; Claude on request when a key is set. */
function Wording({ field, n, ai, onUse }: { field: Field; n: number; ai: boolean; onUse: (label: string) => void }) {
  const [s, setS] = useState<(Improvement & { source?: string }) | "ok" | { error: string } | null>(null);
  const [busy, start] = useTransition();
  if (field.type === "page" || !field.label.trim()) return null;
  if (!s) {
    return <button type="button" className="btn btn-ghost btn-sm wording-btn" onClick={() => setS(improveQuestion(field) ?? "ok")} aria-label={`Suggest better wording for question ${n}`}><Icon name="sparkles" size={13} /> Suggest better wording</button>;
  }
  return (
    <div className="wording" role="status" aria-label={`Wording suggestion for question ${n}`}>
      {s === "ok" ? <p style={{ margin: 0 }}>This question reads well.</p>
        : "error" in s ? <p className="faint" style={{ margin: 0 }}>{s.error}</p>
        : (
          <>
            {s.label !== field.label && <p style={{ margin: 0 }}><strong>“{s.label}”</strong></p>}
            <ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            {s.source === "ai" && <p className="faint" style={{ margin: 0, fontSize: 12 }}>Suggested by Claude.</p>}
            <AiRating key={s.source ?? "built-in"} feature="wording" refId={`q-${field.id}`} source={s.source === "ai" ? "ai" : "built-in"} action={rateAiAction} label="Useful suggestion?" />
          </>
        )}
      <div className="row" style={{ gap: 6 }}>
        {s !== "ok" && !("error" in s) && s.label !== field.label && <button type="button" className="btn btn-sm btn-primary" onClick={() => { onUse(s.label); setS(null); }}>Use this</button>}
        {ai && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(async () => setS(await improveQuestionAction(field.label, field.type).catch(() => ({ error: "Could not reach Claude." }))))}>
          <Icon name="sparkles" size={13} /> {busy ? "Thinking…" : "Ask Claude"}</button>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setS(null)}>Close</button>
      </div>
    </div>
  );
}

export function Builder({ formId, initial, version: v0, ai = false, groups = [] }: { formId: string; initial: Design; version: string; ai?: boolean; groups?: { id: string; name: string; fields: Field[] }[] }) {
  const [d, setD] = useState<Design>(initial);
  // G14a: drag and drop, and questions ticked to save as a reusable group.
  const [dragFrom, setDragFromState] = useState<number | null>(null);
  // Drag events can arrive before React re-renders, so the dragged position is also kept in a ref (read at once).
  const dragRef = useRef<number | null>(null);
  const setDragFrom = (i: number | null) => { dragRef.current = i; setDragFromState(i); };
  const [over, setOver] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [groupMsg, setGroupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [version, setVersion] = useState(v0);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, start] = useTransition();

  const change = (patch: Partial<Design>) => {
    setD((cur) => ({ ...cur, ...patch }));
    setDirty(true);
    setMsg(null);
  };
  const setField = (i: number, patch: Partial<Field>) => change({ fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= d.fields.length) return;
    const next = [...d.fields];
    [next[i], next[j]] = [next[j]!, next[i]!];
    change({ fields: next });
  };
  const dropAt = (to: number) => {
    const from = dragRef.current;
    if (from !== null && from !== to) change({ fields: reorder(d.fields, from, to) });
    setDragFrom(null);
    setOver(null);
  };
  const insertGroup = (fields: Field[]) => {
    const r = instantiateGroup(fields, newId);
    change({ fields: [...d.fields, ...r.fields] });
    setGroupMsg({ ok: true, text: `Added ${r.fields.length} question${r.fields.length === 1 ? "" : "s"}${r.droppedRules ? ` (${r.droppedRules} rule${r.droppedRules === 1 ? "" : "s"} that pointed outside the group removed)` : ""}. Save to keep them.` });
  };
  const saveAsGroup = () => {
    const fields = d.fields.filter((f) => picked.includes(f.id));
    start(async () => {
      const r = await saveGroupAction(groupName, fields).catch(() => ({ error: "Could not save the group." }));
      if ("error" in r) setGroupMsg({ ok: false, text: r.error ?? "Could not save the group." });
      else { setGroupMsg({ ok: true, text: `Saved “${groupName.trim()}” with ${r.count} question${r.count === 1 ? "" : "s"}.` }); setPicked([]); setGroupName(""); }
    });
  };
  const add = (type: FieldType) => {
    const f: Field = { id: newId(), type, label: "", help: "", required: false, options: TYPE_INFO[type].hasOptions ? ["Option 1", "Option 2"] : [] };
    change({ fields: [...d.fields, f] });
    setTimeout(() => document.getElementById(`label-${f.id}`)?.focus(), 30);
  };

  function save() {
    start(async () => {
      const r = await saveDesignAction(formId, { ...d, version }).catch(() => ({ error: "Could not save. Check your connection and try again." }));
      if ("error" in r) setMsg({ ok: false, text: r.error });
      else {
        setVersion(r.version);
        setDirty(false);
        setMsg({ ok: true, text: "All changes saved" });
      }
    });
  }

  // Ctrl/Cmd + S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("beforeunload", leave);
    };
  });

  return (
    <div className="builder">
      <div className="stack" style={{ gap: 14 }}>
        <div className="card card-pad stack">
          <label className="field"><span className="label">Form title</span>
            <input className="input input-lg" value={d.title} maxLength={120} onChange={(e) => change({ title: e.target.value })} /></label>
          <label className="field"><span className="label">Intro text</span>
            <textarea className="textarea" rows={2} value={d.description} maxLength={1000} onChange={(e) => change({ description: e.target.value })} /></label>
        </div>

        <ol className="q-edit-list" aria-label="Questions">
          {d.fields.map((f, i) => {
            const isPage = f.type === "page";
            const n = isPage ? `Page ${i + 1}` : `Question ${i + 1}`;
            const earlier = d.fields.slice(0, i).filter((x) => x.type !== "page" && opsFor(x.type).length && x.label.trim());
            return (
            <li key={f.id} className={`card q-edit ${isPage ? "page-edit" : ""} ${over === i && dragFrom !== null && dragFrom !== i ? "drop-here" : ""}`}
              onDragOver={(e) => { if (dragRef.current !== null) { e.preventDefault(); setOver(i); } }} onDrop={(e) => { e.preventDefault(); dropAt(i); }}>
              <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="drag-handle" draggable aria-label={`Drag question ${i + 1}`} title="Drag to move"
                  onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", f.id); }}
                  onDragEnd={() => { setDragFrom(null); setOver(null); }}>⠿</span>
                <span className="q-chip"><Icon name={TYPE_ICON[f.type]} size={14} /> {i + 1}</span>
                {!isPage && (
                  <label className="row faint" style={{ gap: 4, fontSize: 12.5 }}>
                    <input type="checkbox" checked={picked.includes(f.id)} aria-label={`Pick question ${i + 1} for a group`}
                      onChange={(e) => setPicked((p) => (e.target.checked ? [...p, f.id] : p.filter((x) => x !== f.id)))} /> group
                  </label>
                )}
                <select className="select q-type" value={f.type} aria-label={`Question ${i + 1} type`}
                  onChange={(e) => {
                    const type = e.target.value as FieldType;
                    setField(i, { type, options: TYPE_INFO[type].hasOptions ? (f.options.length >= 2 ? f.options : ["Option 1", "Option 2"]) : [] });
                  }}>
                  {FIELD_TYPES.map((t) => <option key={t} value={t}>{TYPE_INFO[t].label}</option>)}
                </select>
                <div className="row" style={{ gap: 2, marginLeft: "auto" }}>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Move question ${i + 1} down`} disabled={i === d.fields.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Copy question ${i + 1}`}
                    onClick={() => change({ fields: [...d.fields.slice(0, i + 1), { ...f, id: newId() }, ...d.fields.slice(i + 1)] })}>⧉</button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm btn-danger" aria-label={`Delete question ${i + 1}`}
                    onClick={() => change({ fields: d.fields.filter((_, j) => j !== i) })}><Icon name="trash" size={15} /></button>
                </div>
              </div>
              <input id={`label-${f.id}`} className="input q-title" value={f.label} maxLength={200} placeholder={isPage ? "Page title, e.g. “Your visit”" : "Write the question…"}
                aria-label={isPage ? `Page ${i + 1} title` : `Question ${i + 1} text`} onChange={(e) => setField(i, { label: e.target.value })} />
              <input className="input input-sm" value={f.help} maxLength={300} placeholder={isPage ? "Short intro for this page (optional)" : "Help text (optional)"}
                aria-label={`${n} help text`} onChange={(e) => setField(i, { help: e.target.value })} />
              {TYPE_INFO[f.type].hasOptions && (
                <label className="field"><span className="label">Options, one per line</span>
                  <textarea className="textarea" rows={Math.min(8, Math.max(3, f.options.length + 1))} value={f.options.join("\n")}
                    aria-label={`Question ${i + 1} options`} onChange={(e) => setField(i, { options: e.target.value.split("\n") })} /></label>
              )}
              {f.type === "number" && (
                <div className="row" style={{ gap: 10 }}>
                  <input className="input input-sm" type="number" placeholder="Smallest" value={f.min ?? ""} aria-label={`Question ${i + 1} smallest number`}
                    onChange={(e) => setField(i, { min: e.target.value === "" ? null : Number(e.target.value) })} />
                  <input className="input input-sm" type="number" placeholder="Largest" value={f.max ?? ""} aria-label={`Question ${i + 1} largest number`}
                    onChange={(e) => setField(i, { max: e.target.value === "" ? null : Number(e.target.value) })} />
                </div>
              )}
              {(f.type === "short" || f.type === "long") && (
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <input className="input input-sm" type="number" min={0} placeholder="Min length" value={f.minLength ?? ""} aria-label={`Question ${i + 1} shortest answer`} style={{ width: 120 }}
                    onChange={(e) => setField(i, { minLength: e.target.value === "" ? null : Number(e.target.value) })} />
                  <input className="input input-sm" type="number" min={1} placeholder="Max length" value={f.maxLength ?? ""} aria-label={`Question ${i + 1} longest answer`} style={{ width: 120 }}
                    onChange={(e) => setField(i, { maxLength: e.target.value === "" ? null : Number(e.target.value) })} />
                  {f.type === "short" && (
                    <select className="select input-sm" value={f.pattern ?? ""} aria-label={`Question ${i + 1} answer format`} style={{ width: "auto" }}
                      onChange={(e) => setField(i, { pattern: (e.target.value || null) as Field["pattern"] })}>
                      <option value="">Any text</option>
                      {(Object.keys(PATTERNS) as (keyof typeof PATTERNS)[]).map((k) => <option key={k} value={k}>{PATTERNS[k].label}</option>)}
                    </select>
                  )}
                </div>
              )}
              {!isPage && (
                <label className="toggle">
                  <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} aria-label={`Question ${i + 1} required`} />
                  <span className="toggle-ui" aria-hidden="true" /> Required
                </label>
              )}
              <RuleEditor field={f} n={n} earlier={earlier} onChange={(c) => setField(i, { showIf: c })} />
              <Wording key={f.label} field={f} n={i + 1} ai={ai} onUse={(label) => setField(i, { label })} />
            </li>
            );
          })}
        </ol>

        <div className="card card-pad stack">
          <span className="label">Add a question</span>
          <div className="palette">
            {FIELD_TYPES.map((t) => (
              <button key={t} type="button" className="pal" onClick={() => add(t)}>
                <Icon name={TYPE_ICON[t]} size={16} /><span><strong><span className="sr-only">Add </span>{TYPE_INFO[t].label}</strong><small>{TYPE_INFO[t].hint}</small></span>
              </button>
            ))}
          </div>
        </div>

        <div className="card card-pad stack" aria-label="Question groups">
          <span className="label">Reusable groups</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <input className="input input-sm" value={groupName} maxLength={60} placeholder="Group name, e.g. Contact details" aria-label="Group name" style={{ flex: 1, minWidth: 180 }}
              onChange={(e) => setGroupName(e.target.value)} />
            <button type="button" className="btn btn-sm" disabled={!picked.length || !groupName.trim() || saving} onClick={saveAsGroup}>
              Save {picked.length || ""} ticked as a group
            </button>
          </div>
          {groupMsg && <p className={groupMsg.ok ? "faint" : "form-error"} role={groupMsg.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13 }}>{groupMsg.text}</p>}
          <GroupList groups={groups} onInsert={insertGroup} />
        </div>

        <div className="card card-pad">
          <label className="field"><span className="label">Thank-you message (shown after sending)</span>
            <input className="input" value={d.thankYou} maxLength={500} onChange={(e) => change({ thankYou: e.target.value })} /></label>
        </div>
      </div>

      <div className="preview-col">
        <div className="savebar card">
          <span className={`faint ${msg && !msg.ok ? "save-err" : ""}`} role="status">
            {saving ? "Saving…" : msg ? msg.text : dirty ? "Unsaved changes" : "Saved"}
          </span>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !dirty}>
            <Icon name="check" size={15} /> Save
          </button>
        </div>
        <div className="card preview" role="region" aria-label="Live preview" tabIndex={0}>
          <div className="preview-tag"><Icon name="eye" size={13} /> Live preview</div>
          <h2 className="pf-title">{d.title || "Untitled form"}</h2>
          {d.description && <p className="muted pf-desc">{d.description}</p>}
          <div className="stack" style={{ gap: 18 }} inert>
            {(() => {
              let q = 0;
              return d.fields.map((f) => (
                <div key={f.id} className="stack" style={{ gap: 6 }}>
                  {f.showIf && <p className="rule-tag">{describeCondition(f.showIf, d.fields)}</p>}
                  {f.type === "page"
                    ? <div className="pv-page"><strong>{f.label || "Untitled page"}</strong>{f.help && <span className="faint"> · {f.help}</span>}</div>
                    : <FieldView field={f} prefix="p_" n={++q} />}
                </div>
              ));
            })()}
          </div>
          <button type="button" className="btn btn-primary" disabled style={{ marginTop: 18 }}>Send</button>
        </div>
      </div>
    </div>
  );
}

/**
 * The public form. It follows the form's rules as the person types (questions and pages appear or disappear)
 * and shows one step at a time. The server checks everything again with the same rules.
 */
export function PublicForm({ token, fields }: { token: string; fields: Field[] }) {
  const [state, action] = useActionState<PublicState, FormData>(publicSubmitAction, undefined);
  const key = `k${useResetKey(state)}`; // remount after each answer from the server
  const form = useRef<HTMLFormElement>(null);
  const pages = useMemo(() => pagesOf(fields), [fields]);
  const values = (state && "values" in state && state.values) || {};
  const [live, setLive] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [clientErrs, setClientErrs] = useState<Record<string, string>>({});
  const visible = visibleIds(fields, live);
  // Steps that are shown: the page's rule allows it and at least one of its questions is visible.
  const shown = pages.map((_, i) => i).filter((i) => (pages[i]!.id === "_start" || visible.has(pages[i]!.id)) && pages[i]!.fields.some((f) => visible.has(f.id)));
  const cur = Math.min(step, shown.length - 1);
  const last = cur === shown.length - 1;
  const numbers = new Map<string, number>();
  for (const f of fields) if (f.type !== "page" && visible.has(f.id)) numbers.set(f.id, numbers.size + 1);

  const read = () => {
    if (!form.current) return;
    const fd = new FormData(form.current);
    const raw: Record<string, string[]> = {};
    for (const f of fields) {
      raw[f.id] = fd.getAll(`q_${f.id}`).flatMap((v) => (typeof v === "string" ? [v] : v.size > 0 ? [v.name] : []));
    }
    const now = looseAnswers(fields, raw);
    setLive(now);
    // A "required" message disappears as soon as the question is answered.
    setClientErrs((errs) => Object.fromEntries(Object.entries(errs).filter(([id]) => now[id] === undefined)));
  };
  useEffect(read, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const serverErrs = (state && "fieldErrors" in state && state.fieldErrors) || {};
  // After the server finds a problem, go to the first step that has it.
  useEffect(() => {
    const ids = Object.keys(serverErrs);
    if (!ids.length) return;
    const at = shown.findIndex((pi) => pages[pi]!.fields.some((f) => ids.includes(f.id)));
    if (at >= 0) setStep(at);
    setTimeout(() => document.querySelector<HTMLElement>("section:not([hidden]) [aria-invalid=true]")?.scrollIntoView({ block: "center" }), 30);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  function next() {
    const page = pages[shown[cur]!]!;
    const errs: Record<string, string> = {};
    for (const f of page.fields) {
      if (!f.required || !visible.has(f.id)) continue;
      const v = live[f.id];
      if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) errs[f.id] = f.type === "multi" ? "Please pick at least one." : "This question is required.";
    }
    setClientErrs(errs);
    if (Object.keys(errs).length) return;
    setStep(cur + 1);
    form.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  if (state && "ok" in state && state.ok) {
    return (
      <div className="stack done" role="status">
        <span className="done-icon"><Icon name="check" size={26} /></span>
        <h2>Sent!</h2>
        <p className="muted">{state.thankYou}</p>
        <a className="btn" href="">Send another answer</a>
      </div>
    );
  }
  const err = state && "error" in state ? state.error : undefined;
  const multi = shown.length > 1;
  return (
    <form ref={form} action={action} className="stack" style={{ gap: 22 }} key={key} noValidate onChange={read}
      onKeyDown={(e) => { if (e.key === "Enter" && !last && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); next(); } }}>
      <input type="hidden" name="token" value={token} />
      <div className="sr-only" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      {multi && (
        <div className="steps" aria-label="Progress">
          <span className="faint">Step {cur + 1} of {shown.length}{pages[shown[cur]!]!.title ? ` · ${pages[shown[cur]!]!.title}` : ""}</span>
          <div className="steps-bar"><span style={{ width: `${((cur + 1) / shown.length) * 100}%` }} /></div>
        </div>
      )}
      {pages.map((p, pi) => (
        <section key={p.id} className="stack" style={{ gap: 22 }} hidden={shown[cur] !== pi} aria-label={p.title || "Questions"}>
          {multi && p.title && <h2 className="step-title">{p.title}</h2>}
          {multi && p.help && <p className="muted" style={{ marginTop: -14 }}>{p.help}</p>}
          {p.fields.map((f) => (
            <div key={f.id} hidden={!visible.has(f.id)}>
              <FieldView field={f} n={numbers.get(f.id) ?? 0} value={values[f.id]} error={clientErrs[f.id] ?? serverErrs[f.id]} />
            </div>
          ))}
        </section>
      ))}
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="row" style={{ gap: 10 }}>
        {cur > 0 && <button type="button" className="btn btn-lg" onClick={() => { setClientErrs({}); setStep(cur - 1); }}><Icon name="arrowLeft" size={16} /> Back</button>}
        {last
          ? <SubmitButton className="btn btn-primary btn-lg" pending="Sending…">Send <Icon name="arrowRight" size={16} /></SubmitButton>
          : <button type="button" className="btn btn-primary btn-lg" onClick={next}>Next <Icon name="arrowRight" size={16} /></button>}
      </div>
    </form>
  );
}

export function StatusButtons({ formId, status }: { formId: string; status: string }) {
  const [state, action] = useActionState(statusAction, undefined);
  const next = status === "published" ? [["closed", "Close form", "x"]] : status === "closed" ? [["published", "Open again", "bolt"], ["draft", "Back to draft", "file"]] : [["published", "Publish", "bolt"]];
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="formId" value={formId} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {next.map(([s, label, icon]) => (
          <button key={s} name="status" value={s} className={`btn ${s === "published" ? "btn-primary" : ""}`}>
            <Icon name={icon as "bolt"} size={15} /> {label}
          </button>
        ))}
      </div>
      {state?.error && <p className="form-error">{state.error}</p>}
    </form>
  );
}

export function CopyLink({ value, label, multiline }: { value: string; label: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 8, alignItems: "stretch" }}>
      {multiline ? (
        <textarea className="textarea mono" readOnly value={value} aria-label={label} rows={3} onFocus={(e) => e.target.select()} />
      ) : (
        <input className="input mono" readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} />
      )}
      <button type="button" className="btn btn-sm" style={{ alignSelf: "start", height: 42 }} aria-label={`Copy ${label.toLowerCase()}`} onClick={async () => {
        await navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
        <Icon name={copied ? "check" : "external"} size={14} /> {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
