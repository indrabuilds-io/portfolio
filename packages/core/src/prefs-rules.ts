/**
 * Per-person preferences (G2e). Pure rules, unit tested.
 * - time zone: an IANA name the runtime knows (validated with Intl, never trusted from the form)
 * - muted: notification kinds this person does not want (only kinds the app declares)
 * - start page: where sign-in lands, one of the app's own nav screens
 */
export type NotificationKind = { key: string; label: string };
export type Prefs = { timeZone: string | null; muted: string[]; startPage: string | null };
export const NO_PREFS: Prefs = { timeZone: null, muted: [], startPage: null };

let zones: Set<string> | null = null;
export function isTimeZone(x: unknown): x is string {
  if (typeof x !== "string" || !x || x.length > 64) return false;
  zones ??= new Set(Intl.supportedValuesOf("timeZone"));
  if (zones.has(x) || x === "UTC") return true;
  try {
    new Intl.DateTimeFormat("en", { timeZone: x }); // some runtimes accept aliases missing from the list
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(x);
  } catch {
    return false;
  }
}

/** Cleans what the form sent against what the app allows. Unknown values are dropped, never stored. */
export function cleanPrefs(input: { timeZone?: unknown; muted?: unknown; startPage?: unknown }, kinds: NotificationKind[], pages: string[]): Prefs {
  const allowed = new Set(kinds.map((k) => k.key));
  const muted = Array.isArray(input.muted) ? [...new Set(input.muted.filter((m): m is string => typeof m === "string" && allowed.has(m)))].sort() : [];
  return {
    timeZone: isTimeZone(input.timeZone) ? input.timeZone : null,
    muted,
    startPage: typeof input.startPage === "string" && pages.includes(input.startPage) ? input.startPage : null,
  };
}

/** "26 Nov 2026, 14:05" in the person's time zone (UTC when unset), with the zone named so nobody guesses. */
export function formatWhen(d: Date | string, timeZone: string | null): string {
  const tz = timeZone && isTimeZone(timeZone) ? timeZone : "UTC";
  const s = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(d));
  return `${s} ${tz === "UTC" ? "UTC" : tz.split("/").pop()!.replace(/_/g, " ")}`;
}

/** "just now", "5m ago", "3h ago", "2d ago". */
export function ago(d: Date | string, now = Date.now()): string {
  const m = Math.round((now - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}

/** Only in-app paths are stored as notification links. */
export const safeHref = (h: unknown) => (typeof h === "string" && /^\/app(\/[\w\-./?=&%]*)?$/.test(h) ? h : "/app");
