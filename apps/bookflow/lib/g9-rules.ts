/**
 * G9 pure rules (unit tested): custom booking-form questions, shared resources (rooms/equipment) and
 * slot / rebooking suggestions. No database here.
 */
import type { Busy } from "./slots.ts";

// ---------- Booking-form questions ----------

export const QUESTION_KINDS = { text: "Short answer", long: "Long answer", choice: "Pick one", yes_no: "Yes / no" } as const;
export type QuestionKind = keyof typeof QUESTION_KINDS;
export type Question = { id: string; label: string; kind: QuestionKind; options: string[]; required: boolean; service_id: string | null };
export type Answer = { q: string; label: string; a: string };

/** "Red, Blue ,, red" → ["Red", "Blue"]: trimmed, no blanks, no repeats (any case), at most 12. */
export function parseOptions(text: string) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const o of text.split(/[\n,]/).map((x) => x.trim().slice(0, 60)).filter(Boolean)) {
    if (seen.has(o.toLowerCase())) continue;
    seen.add(o.toLowerCase());
    out.push(o);
  }
  return out.slice(0, 12);
}

/** Questions shown for one service: the ones for every service, then the service's own, in list order. */
export const questionsFor = <T extends { service_id: string | null }>(qs: T[], serviceId: string) =>
  qs.filter((q) => q.service_id === null || q.service_id === serviceId);

/** Checks answers against the questions: required ones filled, picks from the list only. Unknown keys ignored. */
export function validateAnswers(qs: Question[], input: Record<string, string>): { answers: Answer[] } | { error: string } {
  const answers: Answer[] = [];
  for (const q of qs) {
    const raw = String(input[q.id] ?? "").replace(/\u0000/g, "").trim().slice(0, q.kind === "long" ? 2000 : 300);
    if (!raw) {
      if (q.required) return { error: `Please answer: ${q.label}` };
      continue;
    }
    if (q.kind === "choice" && !q.options.includes(raw)) return { error: `Please pick one of the options for: ${q.label}` };
    if (q.kind === "yes_no" && raw !== "Yes" && raw !== "No") return { error: `Please answer yes or no: ${q.label}` };
    answers.push({ q: q.id, label: q.label, a: raw });
  }
  return { answers };
}

// ---------- Resources (rooms, equipment) ----------

export type ResBooking = { start: Date; end: Date; resource_ids: string[]; groupKey?: string | null };

/**
 * Times when a resource is fully in use: every stretch where at least `quantity` bookings that need it overlap.
 * A group session (same groupKey) uses the room once, however many people joined.
 */
export function fullIntervals(bookings: ResBooking[], resourceId: string, quantity: number): Busy {
  const seen = new Set<string>();
  const uses: { start: number; end: number }[] = [];
  for (const b of bookings) {
    if (!b.resource_ids.includes(resourceId)) continue;
    if (b.groupKey) { if (seen.has(b.groupKey)) continue; seen.add(b.groupKey); }
    uses.push({ start: b.start.getTime(), end: b.end.getTime() });
  }
  const edges = [...new Set(uses.flatMap((u) => [u.start, u.end]))].sort((a, b) => a - b);
  const out: Busy = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i]!, z = edges[i + 1]!;
    const n = uses.filter((u) => u.start <= a && u.end >= z).length;
    if (n >= quantity) {
      const last = out.at(-1);
      if (last && last.end.getTime() === a) last.end = new Date(z);
      else out.push({ start: new Date(a), end: new Date(z) });
    }
  }
  return out;
}

/** True when a new booking [start, end) still fits every resource it needs. */
export function resourcesFree(start: Date, end: Date, needs: { id: string; quantity: number }[], bookings: ResBooking[]) {
  return needs.every((r) => !fullIntervals(bookings, r.id, r.quantity).some((f) => start < f.end && end > f.start));
}

// ---------- Suggestions ----------

/**
 * The `n` free times closest to a wanted moment (default: the soonest). With a target, ties go to the same
 * time of day, so "Tuesday 10:00 is taken" suggests other days at 10:00 before odd hours.
 */
export function nearestSlots(slots: string[], n = 3, target?: number) {
  if (target === undefined) return [...slots].sort().slice(0, n);
  const tod = (t: number) => ((t % 86_400_000) + 86_400_000) % 86_400_000;
  const score = (t: number) => {
    const sameDayOff = Math.min(Math.abs(tod(t) - tod(target)), 86_400_000 - Math.abs(tod(t) - tod(target)));
    return Math.abs(t - target) / 86_400_000 + sameDayOff / 3_600_000; // 1 day away ≈ 1 hour off the usual time
  };
  return slots.filter((s) => Date.parse(s) !== target).sort((a, b) => score(Date.parse(a)) - score(Date.parse(b)) || a.localeCompare(b)).slice(0, n);
}

export type Visit = { email: string; name: string; service_id: string | null; service_name: string; start: Date };

/**
 * Customers due to rebook: at least 2 past visits for a service, no future booking, and the usual gap
 * (median of their gaps, 7–180 days) has passed. Oldest due first.
 */
export function rebookDue(visits: Visit[], upcoming: Set<string>, now = new Date()) {
  const by = new Map<string, Visit[]>();
  for (const v of visits) {
    if (!v.service_id || v.start > now) continue;
    const k = `${v.email}|${v.service_id}`;
    by.set(k, [...(by.get(k) ?? []), v]);
  }
  const out: { email: string; name: string; service_id: string; service_name: string; last: Date; everyDays: number; dueDays: number; target: Date }[] = [];
  for (const [k, vs] of by) {
    if (vs.length < 2 || upcoming.has(k)) continue;
    vs.sort((a, b) => a.start.getTime() - b.start.getTime());
    const gaps = vs.slice(1).map((v, i) => (v.start.getTime() - vs[i]!.start.getTime()) / 86_400_000).sort((a, b) => a - b);
    const mid = gaps.length % 2 ? gaps[(gaps.length - 1) / 2]! : (gaps[gaps.length / 2 - 1]! + gaps[gaps.length / 2]!) / 2;
    const every = Math.round(mid);
    if (every < 7 || every > 180) continue;
    const last = vs.at(-1)!;
    const target = new Date(last.start.getTime() + every * 86_400_000);
    const due = Math.floor((now.getTime() - target.getTime()) / 86_400_000);
    if (due < 0) continue;
    out.push({ email: last.email, name: last.name, service_id: last.service_id!, service_name: last.service_name, last: last.start, everyDays: every, dueDays: due, target });
  }
  return out.sort((a, b) => b.dueDays - a.dueDays);
}

/**
 * Busy times caused by resources for one service. When the service is a group session, its own sessions do not
 * block joining at the same start (openStart), but they still block other times.
 */
export function resourceBusy(
  bookings: (ResBooking & { service_id: string | null })[], needs: { id: string; quantity: number }[], serviceId: string, isGroup: boolean,
): Busy {
  const own = isGroup ? bookings.filter((b) => b.service_id === serviceId) : [];
  const others = bookings.filter((b) => !own.includes(b));
  const out: Busy = [];
  for (const r of needs) {
    out.push(...fullIntervals(others, r.id, r.quantity));
    const groups = new Map(own.filter((b) => b.resource_ids.includes(r.id)).map((b) => [b.start.getTime(), b]));
    for (const [st, g] of groups) {
      for (const f of fullIntervals([...others, g], r.id, r.quantity)) {
        if (f.start < g.end && f.end > g.start) out.push({ start: f.start, end: f.end, openStart: st });
      }
    }
  }
  return out;
}
