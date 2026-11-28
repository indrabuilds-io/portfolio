"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addRoundAction, saveCompanyAction, savePracticeAction, setDailyLimitAction, setPostedOnAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; message?: string } | undefined;
/** Submit without React 19's automatic reset, so a refused save keeps what was typed. */
const keep = (run: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => run(fd));
};
const Status = ({ s }: { s: St }) =>
  s?.error ? <p className="form-error" role="alert">{s.error}</p> : s?.message ? <p className="form-ok" role="status"><Icon name="check" size={14} /> {s.message}</p> : null;

export function CompanyForm({ c }: { c: { id: string; website: string; background: string; hiring: string; verified: boolean; verify_note: string } }) {
  const [state, run, pending] = useActionState(saveCompanyAction, undefined);
  return (
    <form className="card card-pad stack" style={{ gap: 12 }} aria-label="Company details" onSubmit={keep(run)}>
      <input type="hidden" name="id" value={c.id} />
      <label className="field"><span className="label">Website</span><input className="input" name="website" defaultValue={c.website} placeholder="https://" maxLength={300} /></label>
      <label className="field"><span className="label">What they do</span><textarea className="textarea" name="background" rows={3} maxLength={2000} defaultValue={c.background} placeholder="Product, size, who they sell to, anything you learned" /></label>
      <label className="field"><span className="label">Hiring status</span>
        <select className="select" name="hiring" defaultValue={c.hiring} aria-label="Hiring status">
          <option value="unknown">Not sure</option><option value="hiring">Actively hiring</option><option value="paused">Hiring paused</option>
        </select></label>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" name="verified" defaultChecked={c.verified} /> I checked this company is real</label>
      <label className="field"><span className="label">How you checked</span><input className="input" name="verify_note" defaultValue={c.verify_note} maxLength={300} placeholder="e.g. company registry, LinkedIn page, call with the recruiter" /></label>
      <Status s={state} />
      <div><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save company"}</button></div>
    </form>
  );
}

export function PostedForm({ id, value }: { id: string; value: string | null }) {
  const [state, run, pending] = useActionState(setPostedOnAction, undefined);
  return (
    <form className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Posting date" onSubmit={keep(run)}>
      <input type="hidden" name="id" value={id} />
      <input className="input" type="date" name="posted" defaultValue={value ?? ""} aria-label="Posted on" style={{ width: "auto", height: 34 }} />
      <button className="btn btn-sm" disabled={pending}>Save date</button>
      <Status s={state} />
    </form>
  );
}

export function DailyLimitForm({ limit, today }: { limit: number; today: number }) {
  const [state, run, pending] = useActionState(setDailyLimitAction, undefined);
  return (
    <form className="card card-pad stack" style={{ gap: 10 }} aria-label="Daily application limit" onSubmit={keep(run)}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Daily application limit</h2>
      <p className="muted" style={{ margin: 0 }}>A cap on how many jobs you mark as applied each day. Ten careful applications beat fifty rushed ones. Today: {today} of {limit}.</p>
      <label className="row" style={{ gap: 8 }}>At most
        <input className="input" type="number" name="limit" min={1} max={50} required defaultValue={limit} aria-label="Applications per day" style={{ width: 80, height: 34 }} /> a day
      </label>
      <Status s={state} />
      <div><button className="btn btn-primary btn-sm" disabled={pending}>Save limit</button></div>
    </form>
  );
}

const ROUND_KINDS = [["screen", "Screening call"], ["technical", "Technical"], ["take_home", "Take-home task"], ["onsite", "On-site / panel"], ["final", "Final"], ["other", "Other"]] as const;

export function RoundForm({ jobId }: { jobId: string }) {
  const [state, run, pending] = useActionState(addRoundAction, undefined);
  const [n, setN] = useState(0);
  useEffect(() => { if (state?.ok) setN((x) => x + 1); }, [state]);
  return (
    <form key={n} className="round-form" aria-label="Add a round" onSubmit={keep(run)}>
      <input type="hidden" name="jobId" value={jobId} />
      <input className="input" name="name" required maxLength={80} placeholder="e.g. Technical with the team lead" aria-label="Round name" />
      <select className="select" name="kind" aria-label="Round type" defaultValue="technical">{ROUND_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <input className="input" type="date" name="date" aria-label="Round date" />
      <button className="btn btn-sm" disabled={pending}>Add round</button>
      <Status s={state} />
    </form>
  );
}

/**
 * Timed mock-interview practice: pick a question, answer out loud while the timer runs, stop, jot what to improve.
 * Saved with the time you took, so you can see whether answers get tighter.
 */
export function Practice({ jobId, questions }: { jobId: string; questions: string[] }) {
  const [q, setQ] = useState(questions[0] ?? "");
  const [limit, setLimit] = useState(120);
  const [start, setStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (tick.current) clearInterval(tick.current); }, []);
  const begin = () => {
    setDone(null); setMsg(""); setNotes(""); setElapsed(0);
    const t = Date.now();
    setStart(t);
    tick.current = setInterval(() => setElapsed(Math.floor((Date.now() - t) / 1000)), 250);
  };
  const stop = () => {
    if (tick.current) clearInterval(tick.current);
    setDone(start ? Math.floor((Date.now() - start) / 1000) : elapsed);
    setStart(null);
  };
  const save = () => startTransition(async () => {
    const r = await savePracticeAction({ jobId, question: q, seconds: done ?? 0, limit, notes });
    setMsg("error" in r ? r.error ?? "Could not save." : "Saved to your practice log.");
    if (!("error" in r)) setDone(null);
  });
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const over = (start ? elapsed : done ?? 0) > limit;
  return (
    <div className="card card-pad stack practice" style={{ gap: 10 }} role="group" aria-label="Timed practice">
      <h3 style={{ fontSize: 15, margin: 0 }}>Timed practice</h3>
      <label className="field"><span className="label">Question</span>
        <select className="select" value={q} onChange={(e) => setQ(e.target.value)} disabled={start !== null} aria-label="Practice question">
          {questions.map((x) => <option key={x} value={x}>{x}</option>)}
        </select></label>
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <label className="row" style={{ gap: 6 }}>Time limit
          <select className="select" value={limit} onChange={(e) => setLimit(Number(e.target.value))} disabled={start !== null} aria-label="Time limit" style={{ width: "auto" }}>
            <option value={60}>1 min</option><option value={120}>2 min</option><option value={180}>3 min</option><option value={300}>5 min</option>
          </select></label>
        <span className={`timer ${over ? "over" : ""}`} role="timer" aria-live="off" aria-label="Elapsed time">{mmss(start ? elapsed : done ?? 0)} / {mmss(limit)}</span>
        {start === null ? <button type="button" className="btn btn-primary btn-sm" onClick={begin}>{done === null ? "Start" : "Try again"}</button>
          : <button type="button" className="btn btn-sm" onClick={stop}>Stop</button>}
      </div>
      {done !== null && (
        <>
          <p className="faint" style={{ margin: 0 }} role="status">{done > limit ? `${mmss(done - limit)} over the limit: try a shorter answer with one example.` : `Within the limit (${mmss(done)}).`}</p>
          <label className="field"><span className="label">What to improve next time</span>
            <textarea className="textarea" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Practice notes" /></label>
          <div><button type="button" className="btn btn-primary btn-sm" onClick={save}>Save this try</button></div>
        </>
      )}
      {msg && <p className="faint" role="status" style={{ margin: 0 }}>{msg}</p>}
    </div>
  );
}
