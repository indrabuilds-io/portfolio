/**
 * Time zone helpers built on Intl only (no date library).
 * "Wall time" = the date and clock time people see in a given zone.
 */

/** A zone is valid if Intl can format with it (the built-in list misses some aliases, e.g. Asia/Kolkata). */
export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a zone. */
export function wallParts(d: Date, tz: string) {
  const p = Object.fromEntries(partsFormatter(tz).formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year!, m: +p.month!, d: +p.day!, h: +p.hour!, min: +p.minute!, s: +p.second! };
}

/** Offset of the zone from UTC at that instant, in minutes (e.g. New York in winter = -300). */
export function offsetMinutes(d: Date, tz: string) {
  const w = wallParts(d, tz);
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/**
 * The instant when the clock in `tz` shows `date` (YYYY-MM-DD) at `minutes` after midnight.
 * Two passes handle daylight-saving changes. A wall time that does not exist (spring forward gap)
 * resolves to the next valid instant.
 */
export function zonedToUtc(date: string, minutes: number, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  t = guess - offsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** YYYY-MM-DD of an instant as seen in a zone. */
export function wallDate(d: Date, tz: string) {
  const w = wallParts(d, tz);
  return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

/** Day of week (0 = Sunday) of a YYYY-MM-DD date. */
export function weekday(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function formatTime(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
}

export function formatDay(d: Date | string, tz = "UTC", style: "long" | "short" = "long") {
  const date = typeof d === "string" ? new Date(`${d}T12:00:00Z`) : d;
  return new Intl.DateTimeFormat("en", {
    timeZone: typeof d === "string" ? "UTC" : tz,
    weekday: style,
    month: style === "long" ? "long" : "short",
    day: "numeric",
  }).format(date);
}

/** Short zone label like "GMT-5" or "IST" for display. */
export function zoneLabel(tz: string, at = new Date()) {
  const p = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "short" }).formatToParts(at);
  return p.find((x) => x.type === "timeZoneName")?.value ?? tz;
}

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const toMinutes = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const v = +m[1]! * 60 + +m[2]!;
  return v >= 0 && v <= 24 * 60 ? v : null;
};
