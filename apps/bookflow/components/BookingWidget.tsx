"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { bookAction, daysAction, joinWaitlistAction, slotsAction, suggestAction } from "@/app/actions.ts";
import type { Service } from "@/lib/booking.ts";
import { questionsFor, type Question } from "@/lib/g9-rules.ts";

const money = (c: number) => (c === 0 ? "Free" : new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100));
const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/** Public booking flow: service → day → time → details. Times are shown in the visitor's own time zone by default. */
export function BookingWidget({ wsId, services, businessZone, businessName, staff = [], questions = [] }: {
  wsId: string; services: Service[]; businessZone: string; businessName: string; staff?: { id: string; name: string }[]; questions?: Question[];
}) {
  const [soon, setSoon] = useState<string[] | null>(null);
  const [alts, setAlts] = useState<string[]>([]);
  const bizDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: businessZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const [who, setWho] = useState("");
  const [service, setService] = useState<Service | null>(services.length === 1 ? services[0]! : null);
  const [days, setDays] = useState<{ date: string; free: number; closed: boolean }[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, start] = useTransition();
  const [viewerZone, setViewerZone] = useState(businessZone);
  const [useMine, setUseMine] = useState(true);

  // The visitor's zone is only known in the browser.
  useEffect(() => setViewerZone(Intl.DateTimeFormat().resolvedOptions().timeZone || businessZone), [businessZone]);
  const zone = useMine ? viewerZone : businessZone;
  const timeFmt = useMemo(() => new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "2-digit" }), [zone]);
  const fullFmt = useMemo(() => new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }), [zone]);

  useEffect(() => {
    if (!service) return;
    setDays(null);
    setDate(null);
    setSlots(null);
    setSlot(null);
    setSoon(null);
    start(async () => {
      const [d, s] = await Promise.all([daysAction(wsId, service.id, who), suggestAction(wsId, service.id, who)]);
      setDays(d ?? []);
      setSoon(s);
    });
  }, [service, wsId, who]);

  /** Jump straight to a suggested time (G9). */
  function pickSuggested(iso: string) {
    setDate(bizDate(iso));
    setSlots(null);
    setAlts([]);
    setError("");
    setSlot(iso);
    start(async () => setSlots(await slotsAction(wsId, service!.id, bizDate(iso), who)));
  }
  const dayTime = (iso: string) => new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  function pickDay(d: string) {
    setDate(d);
    setSlot(null);
    setSlots(null);
    start(async () => setSlots(await slotsAction(wsId, service!.id, d, who)));
  }

  const step = !service ? 1 : !slot ? 2 : 3;
  const qs = service ? questionsFor(questions, service.id) : [];

  return (
    <div className="widget card">
      <ol className="steps" aria-label="Steps">
        {["Service", "Time", "Your details"].map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 ? "done" : ""}>
            <span>{step > i + 1 ? <Icon name="check" size={12} /> : i + 1}</span>{s}
          </li>
        ))}
      </ol>

      {error && <p className="form-error" role="alert">{error}</p>}
      {alts.length > 0 && (
        <div className="suggest" role="group" aria-label="Close to the time you wanted">
          <span className="faint">Close to the time you wanted:</span>
          {alts.map((s) => <button key={s} type="button" className="btn btn-sm suggest-chip" onClick={() => pickSuggested(s)}>{dayTime(s)}</button>)}
        </div>
      )}

      {step === 1 && (
        <div className="stack" style={{ gap: 10 }}>
          {services.map((s) => (
            <button key={s.id} type="button" className="svc" onClick={() => setService(s)} style={{ "--sc": s.color } as React.CSSProperties}>
              <span className="svc-bar" />
              <span style={{ flex: 1, textAlign: "left" }}>
                <strong>{s.name}</strong>
                <span className="faint" style={{ display: "block" }}>{s.description}</span>
                {s.capacity > 1 && <span className="badge badge-info" style={{ marginTop: 4 }}>Group session · up to {s.capacity} people</span>}
              </span>
              <span className="svc-meta"><span>{s.duration_min} min</span><strong>{money(s.price_cents)}</strong></span>
            </button>
          ))}
        </div>
      )}

      {step === 2 && service && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setService(null)} disabled={services.length === 1}>
              <Icon name="arrowLeft" size={14} /> {service.name} · {service.duration_min} min
            </button>
            <label className="row faint" style={{ gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={useMine} onChange={(e) => setUseMine(e.target.checked)} />
              Show times in my time zone ({viewerZone.replace(/_/g, " ")})
            </label>
          </div>
          {staff.length > 1 && (
            <label className="row" style={{ gap: 8, fontSize: 14 }}>With
              <select className="select" value={who} onChange={(e) => setWho(e.target.value)} aria-label="With" style={{ width: "auto" }}>
                <option value="">Anyone available</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {soon && soon.length > 0 && !date && (
            <div className="suggest" role="group" aria-label="Soonest free times">
              <span className="faint">Soonest free:</span>
              {soon.map((s) => <button key={s} type="button" className="btn btn-sm suggest-chip" onClick={() => pickSuggested(s)}>{dayTime(s)}</button>)}
            </div>
          )}
          {!days ? (
            <p className="muted">Finding free days…</p>
          ) : days.every((d) => d.free === 0) ? (
            <p className="muted">No free times in the next weeks. Please check back later.</p>
          ) : (
            <div className="days" role="listbox" aria-label="Day">
              {days.map((d) => (
                <button key={d.date} type="button" role="option" aria-selected={date === d.date} disabled={d.free === 0}
                  className="day" onClick={() => pickDay(d.date)}>
                  <span className="day-name">{dayLabel(d.date).split(",")[0]}</span>
                  <span className="day-num">{d.date.slice(8)}</span>
                  <span className="day-free">{d.free ? `${d.free} free` : d.closed ? "Closed" : "Full"}</span>
                </button>
              ))}
            </div>
          )}
          {days && days.some((d) => d.free === 0 && !d.closed) && (
            <Waitlist wsId={wsId} serviceId={service.id} fullDays={days.filter((d) => d.free === 0 && !d.closed).map((d) => d.date)} />
          )}
          {date && (
            <div className="stack" style={{ gap: 8 }}>
              <h3 style={{ fontSize: 15 }}>{dayLabel(date)} <span className="faint">(business day in {businessZone.replace(/_/g, " ")})</span></h3>
              {!slots || loading ? (
                <p className="muted">Loading times…</p>
              ) : slots.length === 0 ? (
                <p className="muted">No free times left on this day.</p>
              ) : (
                <>
                {(() => {
                  // When the visitor's zone puts these times on another date, say so plainly.
                  const local = new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(new Date(slots[0]!));
                  return local !== dayLabel(date) ? <p className="badge badge-info" style={{ justifySelf: "start" }}>In your time zone these times are on {local}</p> : null;
                })()}
                <div className="slots">
                  {slots.map((s) => (
                    <button key={s} type="button" className="slot" onClick={() => setSlot(s)}>{timeFmt.format(new Date(s))}</button>
                  ))}
                </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {step === 3 && service && slot && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            setError("");
            start(async () => {
              const r = await bookAction(wsId, {
                serviceId: service.id, start: slot,
                name: String(fd.get("person") ?? ""), email: String(fd.get("email") ?? ""),
                notes: String(fd.get("notes") ?? ""), website: String(fd.get("website") ?? ""), staffId: who,
                answers: Object.fromEntries(qs.map((q) => [q.id, String(fd.get(`q_${q.id}`) ?? "")])),
              });
              if (r && "error" in r && r.error) {
                setError(r.error);
                if (r.error.startsWith("Sorry")) {
                  const wanted = slot;
                  setSlot(null);
                  pickDay(date!);
                  start(async () => setAlts(await suggestAction(wsId, service.id, who, wanted)));
                }
              }
            });
          }}
        >
          <div className="summary">
            <span className="svc-bar" style={{ "--sc": service.color } as React.CSSProperties} />
            <div style={{ flex: 1 }}>
              <strong>{service.name}</strong> with {staff.find((s) => s.id === who)?.name ?? businessName}
              <div className="muted">{fullFmt.format(new Date(slot))} · {service.duration_min} min</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSlot(null)}>Change</button>
          </div>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="sr-only" aria-hidden="true" />
          <div className="grid cols-2">
            <label className="field"><span className="label">Your name</span><input className="input" name="person" required maxLength={80} autoComplete="name" /></label>
            <label className="field"><span className="label">Email</span><input className="input" name="email" type="email" required autoComplete="email" /></label>
          </div>
          {qs.map((q) => (
            <label key={q.id} className="field"><span className="label">{q.label}{q.required ? "" : " (optional)"}</span>
              {q.kind === "long" ? <textarea className="textarea" name={`q_${q.id}`} rows={3} maxLength={2000} required={q.required} />
                : q.kind === "choice" || q.kind === "yes_no" ? (
                  <select className="select" name={`q_${q.id}`} required={q.required} defaultValue="">
                    <option value="">Choose…</option>
                    {(q.kind === "yes_no" ? ["Yes", "No"] : q.options).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : <input className="input" name={`q_${q.id}`} maxLength={300} required={q.required} />}
            </label>
          ))}
          <label className="field"><span className="label">Anything we should know? (optional)</span>
            <textarea className="textarea" name="notes" rows={3} maxLength={1000} /></label>
          <button className="btn btn-primary btn-lg" disabled={loading}>{loading ? "Booking…" : "Confirm booking"}</button>
        </form>
      )}
    </div>
  );
}

/** Full days: leave your name and get one message if a time opens that day. */
function Waitlist({ wsId, serviceId, fullDays }: { wsId: string; serviceId: string; fullDays: string[] }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [busy, start] = useTransition();
  if (msg?.ok) return <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={13} /> You are on the waitlist. We will write if a time opens.</p>;
  if (!open) return <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>The day you want is full? Join the waitlist</button>;
  return (
    <form className="card card-pad stack waitlist" aria-label="Join the waitlist" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => setMsg(await joinWaitlistAction(wsId, { serviceId, day: String(fd.get("day")), name: String(fd.get("wname")), email: String(fd.get("wemail")) })));
    }}>
      <label className="field"><span className="label">Full day</span>
        <select className="select" name="day" aria-label="Full day">{fullDays.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}</select></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Your name</span><input className="input" name="wname" required maxLength={80} aria-label="Waitlist name" /></label>
        <label className="field"><span className="label">Email</span><input className="input" name="wemail" type="email" required aria-label="Waitlist email" /></label>
      </div>
      {msg?.error && <p className="form-error">{msg.error}</p>}
      <button className="btn btn-primary btn-sm" disabled={busy} style={{ justifySelf: "start" }}>{busy ? "Saving…" : "Join the waitlist"}</button>
    </form>
  );
}
