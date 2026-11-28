"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import {
  addDayOffAction, addStaffAction, customerNotesAction, manualBookingAction, moveBookingAction, saveHoursAction, saveServiceAction,
  saveSettingsAction, toggleStaffAction,
} from "@/app/actions.ts";
import type { Service, Settings, Staff } from "@/lib/booking.ts";
import { hhmm, toMinutes, zonedToUtc } from "@/lib/tz.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");

export function ManualBooking({ services, tz, defaultDate, staff = [] }: { services: Service[]; tz: string; defaultDate: string; staff?: Staff[] }) {
  const [state, action] = useActionState(manualBookingAction, undefined);
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("10:00");
  const m = toMinutes(time);
  const start = m === null ? "" : zonedToUtc(date, m, tz).toISOString();
  if (state?.ok) return <p className="badge badge-ok" role="status"><Icon name="check" size={13} /> Booking added to the calendar</p>;
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <input type="hidden" name="start" value={start} />
      <label className="field"><span className="label">Service</span>
        <select className="select" name="serviceId" defaultValue={state?.values?.serviceId}>
          {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_min} min</option>)}
        </select></label>
      {staff.length > 1 && (
        <label className="field"><span className="label">With</span>
          <select className="select" name="staffId" defaultValue={state?.values?.staffId ?? ""} aria-label="With">
            <option value="">Anyone free</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      )}
      <div className="grid cols-2">
        <label className="field"><span className="label">Date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label className="field"><span className="label">Time ({tz.split("/").pop()?.replace(/_/g, " ")})</span>
          <input className="input" type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} required /></label>
      </div>
      <label className="field"><span className="label">Customer name</span>
        <input className="input" name="person" required maxLength={80} defaultValue={state?.values?.person} /></label>
      <label className="field"><span className="label">Customer email</span>
        <input className="input" name="email" type="email" required defaultValue={state?.values?.email} /></label>
      <label className="field"><span className="label">Notes</span>
        <textarea className="textarea" name="notes" rows={2} defaultValue={state?.values?.notes} /></label>
      <SubmitButton pending="Saving…">Add booking</SubmitButton>
    </form>
  );
}

const COLORS = ["#f97316", "#0ea5e9", "#8b5cf6", "#ef4444", "#22c55e", "#ec4899"];

export function ServiceForm({ service, onDone }: { service?: Service; onDone?: () => void }) {
  const [state, action] = useActionState(async (p: St, fd: FormData) => {
    const r = await saveServiceAction(p, fd);
    if (r?.ok) onDone?.();
    return r;
  }, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {service && <input type="hidden" name="id" value={service.id} />}
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && !service && <p className="badge badge-ok" style={{ justifySelf: "start" }}>Service added</p>}
      <label className="field"><span className="label">Name</span>
        <input className="input" name="svcName" required maxLength={80} defaultValue={v.svcName ?? service?.name} /></label>
      <label className="field"><span className="label">Short description</span>
        <input className="input" name="description" maxLength={300} defaultValue={v.description ?? service?.description} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Length (minutes)</span>
          <input className="input" name="duration" type="number" min={5} max={480} step={5} required defaultValue={v.duration ?? service?.duration_min ?? 30} /></label>
        <label className="field"><span className="label">Price (USD)</span>
          <input className="input" name="price" type="number" min={0} step="0.01" defaultValue={v.price ?? (service ? service.price_cents / 100 : 0)} /></label>
        <label className="field"><span className="label">Places per time</span>
          <input className="input" name="capacity" type="number" min={1} max={50} defaultValue={v.capacity ?? service?.capacity ?? 1} /></label>
      </div>
      <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>More than 1 place makes it a group session: people can book the same time until it is full.</p>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Colour</legend>
        <div className="row" style={{ gap: 8 }}>
          {COLORS.map((c, i) => (
            <label key={c} className="swatch" style={{ background: c }}>
              <input type="radio" name="color" value={c} defaultChecked={service ? service.color === c : i === 0} aria-label={`Colour ${i + 1}`} />
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton pending="Saving…">{service ? "Save service" : "Add service"}</SubmitButton>
    </form>
  );
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
type Range = { weekday: number; start: string; end: string };

/** Weekly opening hours with any number of time ranges per day (for breaks). */
export function HoursEditor({ initial, staffId }: { initial: { weekday: number; start_min: number; end_min: number }[]; staffId: string }) {
  const router = useRouter();
  const [ranges, setRanges] = useState<Range[]>(initial.map((h) => ({ weekday: h.weekday, start: hhmm(h.start_min), end: hhmm(h.end_min) })));
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [busy, start] = useTransition();
  const set = (i: number, patch: Partial<Range>) => setRanges((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  function save() {
    const out: { weekday: number; start: number; end: number }[] = [];
    for (const r of ranges) {
      const s = toMinutes(r.start), e = toMinutes(r.end);
      if (s === null || e === null || e <= s) return setMsg({ error: `${DAYS[r.weekday]}: the end time must be after the start time.` });
      out.push({ weekday: r.weekday, start: s, end: e });
    }
    start(async () => {
      const res = await saveHoursAction(staffId, out);
      setMsg("error" in res ? { error: res.error } : { ok: true });
      router.refresh();
    });
  }

  return (
    <div className="stack">
      {ORDER.map((wd) => {
        const list = ranges.map((r, i) => ({ r, i })).filter(({ r }) => r.weekday === wd);
        return (
          <div key={wd} className="hours-row">
            <strong className="hours-day">{DAYS[wd]}</strong>
            <div className="stack" style={{ gap: 6, flex: 1 }}>
              {list.length === 0 && <span className="faint">Closed</span>}
              {list.map(({ r, i }) => (
                <div key={i} className="row" style={{ gap: 6 }}>
                  <input className="input" type="time" value={r.start} onChange={(e) => set(i, { start: e.target.value })} aria-label={`${DAYS[wd]} from`} style={{ width: 130 }} />
                  <span className="faint">to</span>
                  <input className="input" type="time" value={r.end} onChange={(e) => set(i, { end: e.target.value })} aria-label={`${DAYS[wd]} until`} style={{ width: 130 }} />
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${DAYS[wd]} ${r.start}–${r.end}`}
                    onClick={() => setRanges((all) => all.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Add hours on ${DAYS[wd]}`}
              onClick={() => setRanges((all) => [...all, { weekday: wd, start: list.length ? "13:00" : "09:00", end: list.length ? "17:00" : "17:00" }])}>
              <Icon name="plus" size={14} /> Add
            </button>
          </div>
        );
      })}
      {msg?.error && <p className="form-error">{msg.error}</p>}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save hours"}</button>
        {msg?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Saved</span>}
      </div>
    </div>
  );
}

export function SettingsForm({ settings, zones }: { settings: Settings; zones: string[] }) {
  const [state, action] = useActionState(saveSettingsAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state) + JSON.stringify(settings)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">Business name</span>
        <input className="input" name="business_name" maxLength={80} defaultValue={v.business_name ?? settings.business_name} /></label>
      <label className="field"><span className="label">Time zone</span>
        <input className="input" name="timezone" list="zones" defaultValue={v.timezone ?? settings.timezone} />
        <datalist id="zones">{zones.map((z) => <option key={z} value={z} />)}</datalist></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Break between bookings (min)</span>
          <input className="input" type="number" name="buffer_min" min={0} max={120} defaultValue={v.buffer_min ?? settings.buffer_min} /></label>
        <label className="field"><span className="label">Book at least (hours ahead)</span>
          <input className="input" type="number" name="notice_hours" min={0} max={168} defaultValue={v.notice_hours ?? settings.notice_hours} /></label>
        <label className="field"><span className="label">Book up to (days ahead)</span>
          <input className="input" type="number" name="horizon_days" min={1} max={365} defaultValue={v.horizon_days ?? settings.horizon_days} /></label>
        <label className="field"><span className="label">Online changes up to (hours before)</span>
          <input className="input" type="number" name="cancel_hours" min={0} max={168} defaultValue={v.cancel_hours ?? settings.cancel_hours} /></label>
        <label className="field"><span className="label">Start times every</span>
          <select className="select" name="step_min" defaultValue={v.step_min ?? String(settings.step_min)}>
            <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option>
          </select></label>
      </div>
      <div className="row">
        <SubmitButton pending="Saving…">Save settings</SubmitButton>
        {state?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Saved</span>}
      </div>
    </form>
  );
}

export function DayOffForm() {
  const [state, action] = useActionState(addDayOffAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      <input className="input" type="date" name="day" required aria-label="Day off" style={{ width: 170 }} />
      <input className="input" name="note" placeholder="e.g. Public holiday" maxLength={80} aria-label="Reason" style={{ flex: 1, minWidth: 140 }} />
      <SubmitButton className="btn">Add day off</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
    </form>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 8 }}>
      <input className="input mono" readOnly value={url} aria-label="Public booking link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn" onClick={async () => {
        await navigator.clipboard?.writeText(url).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
        <Icon name={copied ? "check" : "external"} size={15} /> {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function AddStaffForm() {
  const [state, action] = useActionState(addStaffAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }} key={errKey(state)}>
      <input className="input" name="staffName" required maxLength={60} placeholder="Name" aria-label="New staff member" defaultValue={state?.values?.staffName} style={{ flex: 1, minWidth: 160 }} />
      <SubmitButton className="btn">Add person</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
    </form>
  );
}

export function ToggleStaff({ id, active, name }: { id: string; active: boolean; name: string }) {
  const [state, action] = useActionState(toggleStaffAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-sm" aria-label={`${active ? "Pause" : "Resume"} bookings for ${name}`}>{active ? "Pause bookings" : "Take bookings again"}</button>
      {state?.error && <span className="form-error">{state.error}</span>}
    </form>
  );
}

export function MoveBooking({ id, staff, staffId, when }: { id: string; staff: Staff[]; staffId: string | null; when: string }) {
  const [state, action] = useActionState(moveBookingAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }} key={errKey(state)} aria-label="Move booking">
      <input type="hidden" name="id" value={id} />
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <input className="input" type="datetime-local" name="when" required defaultValue={state?.values?.when ?? when} aria-label="New date and time" style={{ width: 220 }} />
        <select className="select" name="staffId" defaultValue={staffId ?? staff[0]?.id} aria-label="New person" style={{ width: "auto" }}>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <SubmitButton className="btn btn-sm" pending="Moving…">Move</SubmitButton>
      </div>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> Moved</p>}
    </form>
  );
}

export function CustomerNotes({ id, notes }: { id: string; notes: string }) {
  const [state, action] = useActionState(customerNotesAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="id" value={id} />
      <label className="field"><span className="label">Notes</span>
        <textarea className="textarea" name="notes" rows={4} maxLength={2000} defaultValue={notes} placeholder="Preferences, allergies, how they like to be contacted…" /></label>
      <div className="row" style={{ gap: 8 }}>
        <SubmitButton className="btn btn-sm" pending="Saving…">Save notes</SubmitButton>
        {state?.ok && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved</span>}
      </div>
    </form>
  );
}
