"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import type { NotificationKind, Prefs } from "../prefs-rules.ts";
import { Icon } from "./icons.tsx";

export type PrefsState = { ok?: boolean; error?: string } | undefined;

/**
 * Account page → Preferences (G2e): time zone, which notifications, start page after sign-in.
 * Controlled inputs submitted with onSubmit + startTransition: a plain form action makes React 19 reset the form,
 * and a reset <select> snaps back to its first option.
 */
export function PrefsSection({ prefs, kinds, pages, action }: {
  prefs: Prefs; kinds: NotificationKind[]; pages: { href: string; label: string }[];
  action: (s: PrefsState, fd: FormData) => Promise<PrefsState>;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [tz, setTz] = useState(prefs.timeZone ?? "");
  // Filled in the browser: the server's and the browser's zone lists can differ, which would break hydration.
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => setZones(["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")]), []);
  const options = tz && !zones.includes(tz) ? [tz, ...zones] : zones;
  const [muted, setMuted] = useState(new Set(prefs.muted));
  const [start, setStart] = useState(prefs.startPage ?? "");
  const [here, setHere] = useState("");
  return (
    <section className="card card-pad stack" aria-label="Preferences">
      <h2 style={{ fontSize: 16 }}>Preferences</h2>
      <form className="stack" style={{ gap: 12 }} aria-label="Preferences form" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => run(fd));
      }}>
        <label className="field">
          <span className="label">Time zone</span>
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <select className="select" name="timeZone" value={tz} onChange={(e) => setTz(e.target.value)} aria-label="Time zone" style={{ maxWidth: 280 }}>
              <option value="">UTC (not set)</option>
              {options.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; setTz(z); setHere(z); }}>
              Use this device&apos;s time zone
            </button>
          </span>
          <span className="faint" style={{ fontSize: 12.5 }}>{here ? `Detected ${here}. ` : ""}Used for times on your notifications and account activity.</span>
        </label>
        {kinds.length > 0 && (
          <fieldset className="fb-kinds" style={{ display: "grid", gap: 6 }}>
            <legend className="label">Notify me about</legend>
            {kinds.map((k) => (
              <label key={k.key}>
                <input type="checkbox" checked={!muted.has(k.key)} onChange={(e) => {
                  const m = new Set(muted);
                  if (e.target.checked) m.delete(k.key); else m.add(k.key);
                  setMuted(m);
                }} /> {k.label}
              </label>
            ))}
            {[...muted].map((m) => <input key={m} type="hidden" name="muted" value={m} />)}
          </fieldset>
        )}
        {pages.some((x) => x.href !== "/app") && <label className="field">
          <span className="label">After sign-in, open</span>
          <select className="select" name="startPage" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start page" style={{ maxWidth: 280 }}>
            <option value="">The home screen</option>
            {pages.filter((p) => p.href !== "/app").map((p) => <option key={p.href} value={p.href}>{p.label}</option>)}
          </select>
        </label>}
        {state?.error && <p className="form-error" role="alert">{state.error}</p>}
        {state?.ok && <p className="form-ok" role="status"><Icon name="check" size={15} /> Preferences saved.</p>}
        <div><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</button></div>
      </form>
    </section>
  );
}
