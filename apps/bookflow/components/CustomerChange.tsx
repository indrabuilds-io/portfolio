"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { cancelOwnBookingAction, rescheduleAction, rescheduleDaysAction, rescheduleSlotsAction, rescheduleSuggestAction } from "@/app/actions.ts";

export function CancelOwnBooking({ token }: { token: string }) {
  const [state, action] = useActionState(cancelOwnBookingAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 6, justifyItems: "center" }}>
      <input type="hidden" name="token" value={token} />
      <SubmitButton className="btn btn-danger" pending="Cancelling…">Cancel booking</SubmitButton>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
    </form>
  );
}

const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/** Pick a new day and time for the same service. The old time is freed only when the new one is saved. */
export function RescheduleWidget({ token, businessZone }: { token: string; businessZone: string }) {
  const [days, setDays] = useState<{ date: string; free: number; closed: boolean }[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const [zone, setZone] = useState(businessZone);
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || businessZone), [businessZone]);
  const fmt = useMemo(() => new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "2-digit" }), [zone]);
  const [near, setNear] = useState<string[]>([]);
  useEffect(() => { start(async () => {
    const [d, n] = await Promise.all([rescheduleDaysAction(token), rescheduleSuggestAction(token)]);
    setDays(d ?? []);
    setNear(n);
  }); }, [token]);
  const dayTime = (iso: string) => new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return (
    <div className="stack" style={{ gap: 14 }}>
      {error && <p className="form-error" role="alert">{error}</p>}
      {near.length > 0 && (
        <div className="suggest" role="group" aria-label="Closest to your current time">
          <span className="faint">Closest to your current time:</span>
          {near.map((s) => (
            <button key={s} type="button" className="btn btn-sm suggest-chip" disabled={busy} onClick={() => start(async () => {
              const r = await rescheduleAction(token, s);
              if (r && "error" in r && r.error) setError(r.error);
            })}>{dayTime(s)}</button>
          ))}
        </div>
      )}
      {!days ? <p className="muted">Finding free days…</p> : (
        <div className="days" role="listbox" aria-label="New day">
          {days.map((d) => (
            <button key={d.date} type="button" role="option" aria-selected={date === d.date} disabled={d.free === 0} className="day"
              onClick={() => { setDate(d.date); setSlots(null); start(async () => setSlots(await rescheduleSlotsAction(token, d.date))); }}>
              <span className="day-name">{dayLabel(d.date).split(",")[0]}</span>
              <span className="day-num">{d.date.slice(8)}</span>
              <span className="day-free">{d.free ? `${d.free} free` : d.closed ? "Closed" : "Full"}</span>
            </button>
          ))}
        </div>
      )}
      {date && (slots === null ? <p className="muted">Loading times…</p> : slots.length === 0 ? <p className="muted">No free times on this day.</p> : (
        <div className="slots" aria-label="New time">
          {slots.map((s) => (
            <button key={s} type="button" className="slot" disabled={busy} onClick={() => start(async () => {
              const r = await rescheduleAction(token, s);
              if (r && "error" in r && r.error) setError(r.error);
            })}>{fmt.format(new Date(s))}</button>
          ))}
        </div>
      ))}
      <p className="faint" style={{ fontSize: 12.5 }}><Icon name="clock" size={12} /> Times shown in your time zone ({zone.replace(/_/g, " ")}).</p>
    </div>
  );
}
