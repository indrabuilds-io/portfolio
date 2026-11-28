"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addQuestionAction, saveResourceAction, serviceNeedsAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
/** Submit without React 19's automatic reset, so a refused save keeps what was typed. */
const keep = (run: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => run(fd));
};
const Status = ({ s, ok }: { s: St; ok: string }) =>
  s?.error ? <p className="form-error" role="alert">{s.error}</p> : s?.ok ? <p className="form-ok" role="status"><Icon name="check" size={14} /> {ok}</p> : null;
/** After a good save the form starts empty again. */
function useFresh(s: St) {
  const [n, setN] = useState(0);
  useEffect(() => { if (s?.ok) setN((x) => x + 1); }, [s]);
  return n;
}

export function QuestionForm({ services }: { services: { id: string; name: string }[] }) {
  const [state, run, pending] = useActionState(addQuestionAction, undefined);
  const [kind, setKind] = useState("text");
  const n = useFresh(state);
  return (
    <form key={n} className="stack" style={{ gap: 10 }} aria-label="New question" onSubmit={keep(run)}>
      <label className="field"><span className="label">Question</span>
        <input className="input" name="label" required maxLength={120} placeholder="e.g. Any allergies we should know about?" defaultValue={state?.values?.label} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Answer type</span>
          <select className="select" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Answer type">
            <option value="text">Short answer</option><option value="long">Long answer</option><option value="choice">Pick one</option><option value="yes_no">Yes / no</option>
          </select></label>
        <label className="field"><span className="label">Ask for</span>
          <select className="select" name="serviceId" aria-label="Ask for" defaultValue="">
            <option value="">Every service</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} only</option>)}
          </select></label>
      </div>
      {kind === "choice" && (
        <label className="field"><span className="label">Options (separate with commas)</span>
          <input className="input" name="options" maxLength={800} placeholder="Short, Medium, Long" defaultValue={state?.values?.options} /></label>
      )}
      <label className="row" style={{ gap: 8 }}><input type="checkbox" name="required" value="1" /> Required</label>
      <Status s={state} ok="Question added to the booking form." />
      <div><button className="btn btn-primary btn-sm" disabled={pending}>Add question</button></div>
    </form>
  );
}

export function ResourceForm({ r }: { r?: { id: string; name: string; kind: string; quantity: number } }) {
  const [state, run, pending] = useActionState(saveResourceAction, undefined);
  const n = useFresh(r ? undefined : state);
  return (
    <form key={n} className="res-form" aria-label={r ? `Edit ${r.name}` : "New room or equipment"} onSubmit={keep(run)}>
      {r && <input type="hidden" name="id" value={r.id} />}
      <input className="input" name="name" required maxLength={60} defaultValue={state?.values?.name ?? r?.name} placeholder="e.g. Room 1" aria-label="Name" />
      <select className="select" name="kind" defaultValue={r?.kind ?? "room"} aria-label="Type">
        <option value="room">Room</option><option value="equipment">Equipment</option>
      </select>
      <input className="input" type="number" name="quantity" min={1} max={50} defaultValue={r?.quantity ?? 1} aria-label="How many" title="How many you have" />
      <button className="btn btn-sm" disabled={pending}>{r ? "Save" : "Add"}</button>
      <Status s={state} ok={r ? "Saved." : "Added."} />
    </form>
  );
}

/** Which rooms/equipment a service needs: a booking is only offered when all of them are free. */
export function NeedsForm({ serviceId, resources, chosen }: { serviceId: string; resources: { id: string; name: string; active: boolean }[]; chosen: string[] }) {
  const [msg, setMsg] = useState("");
  if (!resources.length) return <p className="faint" style={{ margin: 0, fontSize: 13 }}>Add rooms or equipment first (Rooms & equipment) to link them here.</p>;
  return (
    <form className="stack" style={{ gap: 6 }} aria-label="Needs" onSubmit={(e) => {
      e.preventDefault();
      const ids = new FormData(e.currentTarget).getAll("res").map(String);
      startTransition(async () => { const r = await serviceNeedsAction(serviceId, ids); setMsg("error" in r ? r.error ?? "" : "Saved."); });
    }}>
      <span className="label">Needs</span>
      <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
        {resources.map((r) => (
          <label key={r.id} className="row" style={{ gap: 6 }}>
            <input type="checkbox" name="res" value={r.id} defaultChecked={chosen.includes(r.id)} /> {r.name}{!r.active && <span className="faint"> (off)</span>}
          </label>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}><button className="btn btn-sm">Save needs</button>{msg && <span className="faint" role="status">{msg}</span>}</div>
    </form>
  );
}

/** Copies a ready message; the owner sends it from their own email or phone. */
export function CopyNote({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-sm" aria-label={label} data-note={text}
      onClick={() => { navigator.clipboard?.writeText(text).catch(() => {}); setDone(true); }}>
      <Icon name="mail" size={14} /> {done ? "Copied" : "Copy note"}
    </button>
  );
}
