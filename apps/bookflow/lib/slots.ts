import { addDays, weekday, zonedToUtc } from "./tz.ts";

/** Pure slot maths, kept free of the database so it can be unit-tested. */

export type Hours = { weekday: number; start_min: number; end_min: number }[];
/** A busy time. `openStart` marks a group session that still has room: booking the exact same start is allowed. */
export type Busy = { start: Date; end: Date; openStart?: number }[];
export type Rules = { timezone: string; bufferMin: number; noticeHours: number; horizonDays: number; stepMin: number };

/** Free start times for one service on one business-local date. */
export function slotsForDay(
  date: string,
  durationMin: number,
  hours: Hours,
  busy: Busy,
  daysOff: Set<string>,
  rules: Rules,
  now = new Date(),
): Date[] {
  if (daysOff.has(date)) return [];
  const earliest = now.getTime() + rules.noticeHours * 3600_000;
  const latest = now.getTime() + rules.horizonDays * 86400_000;
  const out: Date[] = [];
  for (const w of hours.filter((h) => h.weekday === weekday(date)).sort((a, b) => a.start_min - b.start_min)) {
    for (let m = w.start_min; m + durationMin <= w.end_min; m += rules.stepMin) {
      const start = zonedToUtc(date, m, rules.timezone);
      const end = new Date(start.getTime() + durationMin * 60000);
      if (start.getTime() < earliest || start.getTime() > latest) continue;
      const buf = rules.bufferMin * 60000;
      const clash = busy.some((b) => b.openStart !== start.getTime()
        && start.getTime() < b.end.getTime() + buf && end.getTime() + buf > b.start.getTime());
      if (!clash) out.push(start);
    }
  }
  return out;
}

/** Which of the next N business-local dates have at least one free slot. */
export function openDays(
  from: string,
  count: number,
  durationMin: number,
  hours: Hours,
  busy: Busy,
  daysOff: Set<string>,
  rules: Rules,
  now = new Date(),
) {
  return Array.from({ length: count }, (_, i) => addDays(from, i)).map((date) => ({
    date,
    free: slotsForDay(date, durationMin, hours, busy, daysOff, rules, now).length,
    closed: daysOff.has(date) || !hours.some((h) => h.weekday === weekday(date)),
  }));
}

// ---------- Several staff members, each with their own hours ----------

export type StaffCal = { id: string; hours: Hours };

/** Free start times across staff: each time lists who is free then. */
export function staffSlotsForDay(
  date: string, durationMin: number, staff: StaffCal[], busyBy: Map<string, Busy>, daysOff: Set<string>, rules: Rules, now = new Date(),
) {
  const at = new Map<number, string[]>();
  for (const st of staff) {
    for (const d of slotsForDay(date, durationMin, st.hours, busyBy.get(st.id) ?? [], daysOff, rules, now)) {
      at.set(d.getTime(), [...(at.get(d.getTime()) ?? []), st.id]);
    }
  }
  return [...at].sort((a, b) => a[0] - b[0]).map(([t, ids]) => ({ start: new Date(t), staff: ids }));
}

export function staffOpenDays(
  from: string, count: number, durationMin: number, staff: StaffCal[], busyBy: Map<string, Busy>, daysOff: Set<string>, rules: Rules, now = new Date(),
) {
  return Array.from({ length: count }, (_, i) => addDays(from, i)).map((date) => ({
    date,
    free: staffSlotsForDay(date, durationMin, staff, busyBy, daysOff, rules, now).length,
    closed: daysOff.has(date) || !staff.some((st) => st.hours.some((h) => h.weekday === weekday(date))),
  }));
}

/** "Anyone" bookings go to the free person with the fewest bookings that day (then in list order). */
export function pickStaff(free: string[], loadToday: Map<string, number>, order: string[]) {
  return [...free].sort((a, b) => (loadToday.get(a) ?? 0) - (loadToday.get(b) ?? 0) || order.indexOf(a) - order.indexOf(b))[0] ?? null;
}

/** Customers may cancel or move online only until `cancelHours` before the start. */
export function canChangeOnline(startsAt: Date, cancelHours: number, now = new Date()) {
  return startsAt.getTime() - now.getTime() >= cancelHours * 3600_000;
}

/**
 * Busy times for one service: bookings of a group service (capacity > 1) at the same start stay open
 * until full; everything else blocks the time as usual.
 */
export function busyFor(
  bookings: { start: Date; end: Date; service_id: string | null }[], serviceId: string, capacity: number,
): Busy {
  const groups = new Map<number, number>();
  if (capacity > 1) for (const b of bookings) if (b.service_id === serviceId) groups.set(b.start.getTime(), (groups.get(b.start.getTime()) ?? 0) + 1);
  return bookings.map((b) => {
    const n = b.service_id === serviceId ? groups.get(b.start.getTime()) : undefined;
    return n !== undefined && n < capacity ? { start: b.start, end: b.end, openStart: b.start.getTime() } : { start: b.start, end: b.end };
  });
}
