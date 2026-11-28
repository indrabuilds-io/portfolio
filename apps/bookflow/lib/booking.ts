import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { newToken } from "./seed.ts";
import {
  busyFor, canChangeOnline, pickStaff, staffOpenDays, staffSlotsForDay, type Busy, type Hours, type Rules, type StaffCal,
} from "./slots.ts";
import { addDays, isValidZone, wallDate, zonedToUtc } from "./tz.ts";
import { notifyWaitlist, queueFor } from "./outbox.ts";
import { nearestSlots, questionsFor, resourceBusy, validateAnswers, type Answer } from "./g9-rules.ts";
import { serviceNeeds, workspaceQuestions } from "./g9-base.ts";

/**
 * Booking data. Owner functions are scoped to the signed-in workspace; public functions take
 * the workspace id from the public booking link and only ever read services, hours and free times.
 * Every staff member has their own hours and bookings; "anyone" bookings go to the least busy free person.
 * Rule: inside sql().begin(tx => …) only `tx` is used.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Settings = {
  business_name: string; timezone: string; buffer_min: number; notice_hours: number; horizon_days: number; step_min: number; cancel_hours: number;
};
export type Service = { id: string; name: string; description: string; duration_min: number; price_cents: number; color: string; active: boolean; capacity: number };
export type Staff = { id: string; name: string; color: string; active: boolean };
export type Booking = {
  id: string; service_id: string | null; service_name: string; starts_at: Date; ends_at: Date; customer_name: string;
  customer_email: string; notes: string; status: "confirmed" | "cancelled" | "no_show"; source: string; token: string; color: string | null;
  staff_id: string | null; staff_name: string | null; reschedule_count: number; answers?: Answer[];
};

const rulesOf = (s: Settings): Rules => ({
  timezone: s.timezone, bufferMin: s.buffer_min, noticeHours: s.notice_hours, horizonDays: s.horizon_days, stepMin: s.step_min,
});

/** New (non-demo) workspaces get sensible defaults the first time they open the app. */
export async function getSettings(ws: string): Promise<Settings> {
  const [s] = await sql()`select business_name, timezone, buffer_min, notice_hours, horizon_days, step_min, cancel_hours from bf_settings where workspace_id = ${ws}`;
  if (s) return s as unknown as Settings;
  await sql().begin(async (tx) => {
    const [w] = await tx`select name from core_workspaces where id = ${ws}`;
    const [ins] = await tx`insert into bf_settings (workspace_id, business_name) values (${ws}, ${(w?.name as string) ?? "My business"})
      on conflict do nothing returning workspace_id`;
    if (!ins) return;
    const [st] = await tx`insert into bf_staff (workspace_id, name) values (${ws}, ${(w?.name as string) ?? "Me"}) returning id`;
    for (const wd of [1, 2, 3, 4, 5]) {
      await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws}, ${st!.id}, ${wd}, 540, 1020)`;
    }
    await tx`insert into bf_services (workspace_id, name, description, duration_min, price_cents)
      values (${ws}, 'Consultation', 'A 30-minute meeting.', 30, 0)`;
  });
  return getSettings(ws);
}

export async function updateSettings(ws: string, input: Record<string, string>) {
  const cur = await getSettings(ws);
  const tz = clean(input.timezone ?? cur.timezone, 64);
  if (!isValidZone(tz)) return { error: "That time zone is not recognised." };
  const num = (k: string, min: number, max: number, def: number) => {
    const v = Number(input[k]);
    return input[k] !== undefined && input[k] !== "" && Number.isInteger(v) && v >= min && v <= max ? v : def;
  };
  const step = [15, 30, 60].includes(Number(input.step_min)) ? Number(input.step_min) : cur.step_min;
  await sql()`update bf_settings set business_name = ${clean(input.business_name ?? "", 80) || cur.business_name}, timezone = ${tz},
    buffer_min = ${num("buffer_min", 0, 120, cur.buffer_min)}, notice_hours = ${num("notice_hours", 0, 168, cur.notice_hours)},
    horizon_days = ${num("horizon_days", 1, 365, cur.horizon_days)}, step_min = ${step},
    cancel_hours = ${num("cancel_hours", 0, 168, cur.cancel_hours)}
    where workspace_id = ${ws}`;
  return { ok: true as const };
}

// ---------- Services ----------

export async function listServices(ws: string, onlyActive = false) {
  const rows = await sql()`select id, name, description, duration_min, price_cents, color, active, capacity from bf_services
    where workspace_id = ${ws} and (${!onlyActive} or active) order by active desc, duration_min, name`;
  return rows as unknown as Service[];
}

export async function saveService(ws: string, input: { id?: string; name: string; description: string; duration: string; price: string; color: string; capacity?: string }) {
  const name = clean(input.name, 80);
  const duration = Number(input.duration);
  const price = Math.round(Number(input.price || "0") * 100);
  const capacity = input.capacity ? Number(input.capacity) : 1;
  if (!name) return { error: "Please name the service." };
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) return { error: "Length must be 5 to 480 minutes." };
  if (!Number.isFinite(price) || price < 0) return { error: "Price must be zero or more." };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) return { error: "Places per time must be 1 to 50." };
  const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "#f97316";
  if (input.id && isUuid(input.id)) {
    await sql()`update bf_services set name = ${name}, description = ${clean(input.description, 300)}, duration_min = ${duration},
      price_cents = ${price}, color = ${color}, capacity = ${capacity} where id = ${input.id} and workspace_id = ${ws}`;
  } else {
    await sql()`insert into bf_services (workspace_id, name, description, duration_min, price_cents, color, capacity)
      values (${ws}, ${name}, ${clean(input.description, 300)}, ${duration}, ${price}, ${color}, ${capacity})`;
  }
  return { ok: true as const };
}

export async function toggleService(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`update bf_services set active = not active where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Staff ----------

export async function listStaff(ws: string, onlyActive = false) {
  await getSettings(ws);
  const rows = await sql()`select id, name, color, active from bf_staff where workspace_id = ${ws} and (${!onlyActive} or active) order by position, created_at`;
  return rows as unknown as Staff[];
}

const STAFF_COLORS = ["#f97316", "#0ea5e9", "#8b5cf6", "#ef4444", "#22c55e", "#ec4899"];

export async function addStaff(ws: string, name: string, color: string) {
  const n = clean(name, 60);
  if (!n) return { error: "Add a name." };
  const [c] = await sql()`select count(*)::int as n from bf_staff where workspace_id = ${ws}`;
  if ((c!.n as number) >= 20) return { error: "Up to 20 staff members." };
  const [st] = await sql()`insert into bf_staff (workspace_id, name, color, position)
    values (${ws}, ${n}, ${/^#[0-9a-f]{6}$/i.test(color) ? color : STAFF_COLORS[(c!.n as number) % STAFF_COLORS.length]}, ${c!.n as number}) returning id`;
  return { ok: true as const, id: st!.id as string };
}

/** Pausing a person keeps their bookings but stops new ones. The last active person cannot be paused. */
export async function toggleStaff(ws: string, id: string) {
  if (!isUuid(id)) return { error: "Not found." };
  const [st] = await sql()`select active from bf_staff where id = ${id} and workspace_id = ${ws}`;
  if (!st) return { error: "Not found." };
  if (st.active) {
    const [c] = await sql()`select count(*)::int as n from bf_staff where workspace_id = ${ws} and active`;
    if ((c!.n as number) <= 1) return { error: "Keep at least one person taking bookings." };
  }
  await sql()`update bf_staff set active = not active where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function getHours(ws: string, staffId?: string) {
  const rows = await sql()`select weekday, start_min, end_min from bf_hours
    where workspace_id = ${ws} and (${staffId ?? null}::uuid is null or staff_id = ${staffId ?? null}) order by weekday, start_min`;
  return rows as unknown as Hours;
}

/** Replaces one person's whole week. Ranges must not overlap within a day. */
export async function saveHours(ws: string, staffId: string, ranges: { weekday: number; start: number; end: number }[]) {
  if (!isUuid(staffId)) return { error: "Choose a person." };
  const [st] = await sql()`select 1 from bf_staff where id = ${staffId} and workspace_id = ${ws}`;
  if (!st) return { error: "Choose a person." };
  const valid = ranges.filter((r) => Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6 && r.end > r.start && r.start >= 0 && r.end <= 1440);
  for (let d = 0; d < 7; d++) {
    const day = valid.filter((r) => r.weekday === d).sort((a, b) => a.start - b.start);
    for (let i = 1; i < day.length; i++) if (day[i]!.start < day[i - 1]!.end) return { error: "Two time ranges on the same day overlap." };
  }
  await sql().begin(async (tx) => {
    await tx`delete from bf_hours where workspace_id = ${ws} and staff_id = ${staffId}`;
    for (const r of valid) await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws}, ${staffId}, ${r.weekday}, ${r.start}, ${r.end})`;
  });
  return { ok: true as const };
}

export async function daysOff(ws: string) {
  const rows = await sql()`select to_char(day, 'YYYY-MM-DD') as day, note from bf_days_off where workspace_id = ${ws} and day >= current_date - 1 order by day`;
  return rows as unknown as { day: string; note: string }[];
}

export async function addDayOff(ws: string, day: string, note: string) {
  if (!isDate(day)) return { error: "Pick a date." };
  await sql()`insert into bf_days_off (workspace_id, day, note) values (${ws}, ${day}, ${clean(note, 80)})
    on conflict (workspace_id, day) do update set note = excluded.note`;
  return { ok: true as const };
}

export async function removeDayOff(ws: string, day: string) {
  if (!isDate(day)) return;
  await sql()`delete from bf_days_off where workspace_id = ${ws} and day = ${day}`;
}

// ---------- Owner views ----------

export async function bookingsBetween(ws: string, from: Date, to: Date, includeCancelled = false, staffId?: string) {
  const rows = await sql()`select b.*, s.color, st.name as staff_name from bf_bookings b
      left join bf_services s on s.id = b.service_id left join bf_staff st on st.id = b.staff_id
    where b.workspace_id = ${ws} and b.starts_at < ${to} and b.ends_at > ${from}
      and (${includeCancelled} or b.status = 'confirmed')
      and (${staffId ?? null}::uuid is null or b.staff_id = ${staffId ?? null})
    order by b.starts_at`;
  return rows as unknown as Booking[];
}

/** One booking by id, whatever week it is in (the calendar keeps its details open after a move to another week). */
export async function bookingById(ws: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const [row] = await sql()`select b.*, s.color, st.name as staff_name from bf_bookings b
      left join bf_services s on s.id = b.service_id left join bf_staff st on st.id = b.staff_id
    where b.workspace_id = ${ws} and b.id = ${id}`;
  return row as unknown as Booking | undefined;
}

export async function stats(ws: string, tz: string) {
  const today = wallDate(new Date(), tz);
  const dayStart = zonedToUtc(today, 0, tz);
  const weekEnd = zonedToUtc(addDays(today, 7), 0, tz);
  const [r] = await sql()`select
      count(*) filter (where starts_at >= ${dayStart} and starts_at < ${new Date(dayStart.getTime() + 86400_000)} and status = 'confirmed')::int as today,
      count(*) filter (where starts_at >= ${dayStart} and starts_at < ${weekEnd} and status = 'confirmed')::int as week,
      coalesce(sum(s.price_cents) filter (where starts_at >= ${dayStart} and starts_at < ${weekEnd} and status = 'confirmed'), 0)::int as revenue,
      count(*) filter (where status = 'cancelled' and cancelled_at > now() - interval '30 days')::int as cancelled,
      count(*) filter (where status = 'no_show' and starts_at > now() - interval '30 days')::int as no_shows
    from bf_bookings b left join bf_services s on s.id = b.service_id where b.workspace_id = ${ws}`;
  return r as unknown as { today: number; week: number; revenue: number; cancelled: number; no_shows: number };
}

// ---------- Availability ----------

type Row = { start: Date; end: Date; service_id: string | null; staff_id: string | null; id: string; resource_ids: string[]; groupKey: string | null };
type Db = ReturnType<typeof sql> | TransactionSql<Record<string, unknown>>;

async function bookingsNear(db: Db, ws: string, from: Date, to: Date): Promise<Row[]> {
  const rows = await db`select b.id, b.starts_at, b.ends_at, b.service_id, b.staff_id, b.resource_ids, coalesce(s.capacity, 1) as capacity
    from bf_bookings b left join bf_services s on s.id = b.service_id
    where b.workspace_id = ${ws} and b.status = 'confirmed' and b.starts_at < ${to} and b.ends_at > ${from}`;
  return rows.map((r) => {
    const start = new Date(r.starts_at as Date);
    return {
      id: r.id as string, start, end: new Date(r.ends_at as Date), service_id: r.service_id as string | null, staff_id: r.staff_id as string | null,
      resource_ids: (r.resource_ids as string[] | null) ?? [],
      // A group session uses its room once, however many people joined.
      groupKey: (r.capacity as number) > 1 && r.service_id ? `${r.service_id}@${start.getTime()}` : null,
    };
  });
}

/** Busy times per staff member for one service (group sessions stay open until full). */
function busyByStaff(rows: Row[], serviceId: string, capacity: number, excludeId?: string, extra: Busy = [], staffIds: string[] = []) {
  const map = new Map<string, Busy>();
  const by = new Map<string, Row[]>();
  for (const r of rows) if (r.id !== excludeId && r.staff_id) by.set(r.staff_id, [...(by.get(r.staff_id) ?? []), r]);
  for (const [id, list] of by) map.set(id, busyFor(list, serviceId, capacity));
  // G9: times when a room or piece of equipment the service needs is fully in use are busy for everyone.
  if (extra.length) for (const id of new Set([...staffIds, ...map.keys()])) map.set(id, [...(map.get(id) ?? []), ...extra]);
  return map;
}

type Svc = { id: string; name: string; duration_min: number; capacity: number; needs: { id: string; name: string; quantity: number }[] };
/** Resource-caused busy times for a service (G9). */
const resBusy = (rows: Row[], svc: Svc, excludeId?: string) =>
  svc.needs.length ? resourceBusy(rows.filter((r) => r.id !== excludeId), svc.needs, svc.id, svc.capacity > 1) : [];
/** Every busy time for a service, per person, including resources. */
const busyAll = (rows: Row[], svc: Svc, cals: StaffCal[], excludeId?: string) =>
  busyByStaff(rows, svc.id, svc.capacity, excludeId, resBusy(rows, svc, excludeId), cals.map((c) => c.id));

async function context(ws: string, staffId?: string) {
  const [settings, staff, hours, off] = await Promise.all([
    getSettings(ws), listStaff(ws, true),
    sql()`select staff_id, weekday, start_min, end_min from bf_hours where workspace_id = ${ws}`,
    daysOff(ws),
  ]);
  const chosen = staffId && isUuid(staffId) ? staff.filter((s) => s.id === staffId) : staff;
  const cals: StaffCal[] = chosen.map((s) => ({
    id: s.id,
    hours: hours.filter((h) => h.staff_id === s.id).map((h) => ({ weekday: h.weekday as number, start_min: h.start_min as number, end_min: h.end_min as number })),
  }));
  return { settings, staff, cals, off: new Set(off.map((d) => d.day)), rules: rulesOf(settings) };
}

// ---------- Public booking page ----------

export async function publicBusiness(wsId: string) {
  if (!isUuid(wsId)) return null;
  const [w] = await sql()`select id from core_workspaces where id = ${wsId} and app = 'bookflow'`;
  if (!w) return null;
  const settings = await getSettings(wsId);
  const [services, staff] = await Promise.all([listServices(wsId, true), listStaff(wsId, true)]);
  const questions = await workspaceQuestions(wsId);
  return { settings, services, staff: staff.map((s) => ({ id: s.id, name: s.name })), questions };
}

async function activeService(wsId: string, serviceId: string) {
  if (!isUuid(serviceId)) return null;
  const [svc] = await sql()`select id, name, duration_min, capacity from bf_services where id = ${serviceId} and workspace_id = ${wsId} and active`;
  if (!svc) return null;
  return { ...(svc as unknown as Omit<Svc, "needs">), needs: await serviceNeeds(svc.id as string) } as Svc;
}

/** Days in the next 4 weeks (business time) with free slots for a service (and person, if chosen). */
export async function publicDays(wsId: string, serviceId: string, staffId?: string, excludeId?: string) {
  const svc = await activeService(wsId, serviceId);
  if (!svc) return null;
  const { settings, cals, off, rules } = await context(wsId, staffId);
  const today = wallDate(new Date(), settings.timezone);
  const count = Math.min(28, settings.horizon_days + 1);
  const rows = await bookingsNear(sql(), wsId, zonedToUtc(today, 0, settings.timezone), zonedToUtc(addDays(today, count + 1), 0, settings.timezone));
  return staffOpenDays(today, count, svc.duration_min, cals, busyAll(rows, svc, cals, excludeId), off, rules);
}

export async function publicSlots(wsId: string, serviceId: string, date: string, staffId?: string, excludeId?: string) {
  if (!isDate(date)) return [];
  const svc = await activeService(wsId, serviceId);
  if (!svc) return [];
  const { settings, cals, off, rules } = await context(wsId, staffId);
  const rows = await bookingsNear(sql(), wsId, zonedToUtc(addDays(date, -1), 0, settings.timezone), zonedToUtc(addDays(date, 2), 0, settings.timezone));
  return staffSlotsForDay(date, svc.duration_min, cals, busyAll(rows, svc, cals, excludeId), off, rules).map((s) => s.start.toISOString());
}

/**
 * Books a slot. The slot is re-checked inside a locked transaction, so two people clicking the
 * same time at once can never both get it. "Anyone" picks the least busy free person.
 */
export async function book(
  wsId: string,
  input: { serviceId: string; start: string; name: string; email: string; notes: string; staffId?: string; answers?: Record<string, string> },
  opts: { manual?: boolean } = {},
) {
  const name = clean(input.name, 80);
  const email = clean(input.email, 160).toLowerCase();
  if (!name) return { error: "Please enter your name." };
  if (!EMAIL.test(email)) return { error: "Please enter a valid email." };
  const svc = await activeService(wsId, input.serviceId);
  if (!svc) return { error: "That service is no longer available." };
  const start = new Date(input.start);
  if (Number.isNaN(start.getTime())) return { error: "Please choose a time." };
  const end = new Date(start.getTime() + svc.duration_min * 60000);
  const { settings, staff, cals, off, rules } = await context(wsId, input.staffId || undefined);
  if (!cals.length) return { error: "That person is not taking bookings." };
  const date = wallDate(start, settings.timezone);
  const token = newToken();
  // G9: the business's own questions (owners booking by hand may leave them empty).
  const checked = opts.manual ? { answers: [] } : validateAnswers(questionsFor(await workspaceQuestions(wsId), svc.id), input.answers ?? {});
  if ("error" in checked) return { error: checked.error };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`bf:${wsId}`}))`;
    const rows = await bookingsNear(tx, wsId, new Date(start.getTime() - 86400_000), new Date(end.getTime() + 86400_000));
    const busy = busyAll(rows, svc, cals);
    let free: string[];
    if (opts.manual) {
      const roomClash = resBusy(rows, svc).some((b) => b.openStart !== start.getTime() && start < b.end && end > b.start);
      if (roomClash) return { error: `No free ${svc.needs.map((n) => n.name).join(" / ")} at that time.` };
      // Owners may book outside hours and notice rules; only real overlaps for that person are refused.
      free = cals.filter((c) => !(busy.get(c.id) ?? []).some((b) => b.openStart !== start.getTime() && start < b.end && end > b.start)).map((c) => c.id);
      if (!free.length) return { error: "That time overlaps another booking." };
    } else {
      free = staffSlotsForDay(date, svc.duration_min, cals, busy, off, rules).find((s) => s.start.getTime() === start.getTime())?.staff ?? [];
      if (!free.length) return { error: "Sorry, that time was just taken. Please pick another." };
    }
    const load = new Map<string, number>();
    for (const r of rows) if (r.staff_id && wallDate(r.start, settings.timezone) === date) load.set(r.staff_id, (load.get(r.staff_id) ?? 0) + 1);
    const who = pickStaff(free, load, staff.map((s) => s.id))!;
    const [row] = await tx`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email, notes, source, token, staff_id, answers, resource_ids)
      values (${wsId}, ${svc.id}, ${svc.name}, ${start}, ${end}, ${name}, ${email}, ${clean(input.notes, 1000)},
        ${opts.manual ? "manual" : "online"}, ${token}, ${who}, ${tx.json(checked.answers)}, ${svc.needs.map((n) => n.id)}::uuid[]) returning id`;
    await queueFor(tx, row!.id as string, "confirmation");
    await tx`insert into bf_customers (workspace_id, email, name) values (${wsId}, ${email}, ${name}) on conflict (workspace_id, email) do nothing`;
    return { ok: true as const, token };
  });
}

export async function bookingByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [b] = await sql()`select b.*, s.color, st.business_name, st.timezone, st.cancel_hours, sf.name as staff_name from bf_bookings b
    join bf_settings st on st.workspace_id = b.workspace_id left join bf_services s on s.id = b.service_id
    left join bf_staff sf on sf.id = b.staff_id
    where b.token = ${token}`;
  return (b ?? null) as (Booking & { workspace_id: string; business_name: string; timezone: string; cancel_hours: number }) | null;
}

const windowError = (b: { business_name: string; cancel_hours: number }) =>
  `Changes need at least ${b.cancel_hours} hour${b.cancel_hours === 1 ? "" : "s"}' notice. Please contact ${b.business_name} directly.`;

export async function cancelByToken(token: string) {
  const b = await bookingByToken(token);
  if (!b) return { error: "Booking not found." };
  if (b.status === "cancelled") return { ok: true as const };
  if (b.status !== "confirmed") return { error: "This booking can no longer be changed." };
  if (!canChangeOnline(new Date(b.starts_at), b.cancel_hours)) return { error: windowError(b) };
  await sql().begin(async (tx) => {
    await tx`update bf_bookings set status = 'cancelled', cancelled_at = now() where id = ${b.id}`;
    await queueFor(tx, b.id, "cancelled");
    await notifyWaitlist(tx, b.id);
  });
  return { ok: true as const };
}

/** Customer moves their own booking (same service) to another free time, within the cancellation window. */
export async function rescheduleByToken(token: string, startIso: string) {
  const b = await bookingByToken(token);
  if (!b || !b.service_id) return { error: "Booking not found." };
  if (b.status !== "confirmed") return { error: "This booking can no longer be changed." };
  if (!canChangeOnline(new Date(b.starts_at), b.cancel_hours)) return { error: windowError(b) };
  const svc = await activeService(b.workspace_id, b.service_id);
  if (!svc) return { error: "That service is no longer offered. Please contact us." };
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return { error: "Please choose a time." };
  const end = new Date(start.getTime() + svc.duration_min * 60000);
  const { settings, staff, cals, off, rules } = await context(b.workspace_id);
  const date = wallDate(start, settings.timezone);
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`bf:${b.workspace_id}`}))`;
    const rows = await bookingsNear(tx, b.workspace_id, new Date(start.getTime() - 86400_000), new Date(end.getTime() + 86400_000));
    const free = staffSlotsForDay(date, svc.duration_min, cals, busyAll(rows, svc, cals, b.id), off, rules)
      .find((s) => s.start.getTime() === start.getTime())?.staff ?? [];
    if (!free.length) return { error: "Sorry, that time was just taken. Please pick another." };
    // Keep the same person when they are free; otherwise the least busy free person.
    const who = b.staff_id && free.includes(b.staff_id) ? b.staff_id : pickStaff(free, new Map(), staff.map((s) => s.id))!;
    await tx`update bf_bookings set starts_at = ${start}, ends_at = ${end}, staff_id = ${who}, reschedule_count = reschedule_count + 1 where id = ${b.id}`;
    await queueFor(tx, b.id, "moved");
    return { ok: true as const };
  });
}

export async function cancelByOwner(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql().begin(async (tx) => {
    const [b] = await tx`update bf_bookings set status = 'cancelled', cancelled_at = now() where id = ${id} and workspace_id = ${ws} and status = 'confirmed' returning id`;
    if (!b) return;
    await queueFor(tx, id, "cancelled");
    await notifyWaitlist(tx, id);
  });
}

/** Owner moves a booking to any time (and person); only real overlaps for that person are refused. */
export async function moveByOwner(ws: string, id: string, localDateTime: string, staffId: string) {
  if (!isUuid(id) || !isUuid(staffId)) return { error: "Booking not found." };
  const m = localDateTime.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return { error: "Pick a date and time." };
  const settings = await getSettings(ws);
  const start = zonedToUtc(m[1]!, Number(m[2]) * 60 + Number(m[3]), settings.timezone);
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`bf:${ws}`}))`;
    const [b] = await tx`select id, starts_at, ends_at from bf_bookings where id = ${id} and workspace_id = ${ws} and status = 'confirmed'`;
    if (!b) return { error: "Booking not found." };
    const [st] = await tx`select 1 from bf_staff where id = ${staffId} and workspace_id = ${ws}`;
    if (!st) return { error: "Choose a person." };
    const end = new Date(start.getTime() + (new Date(b.ends_at as Date).getTime() - new Date(b.starts_at as Date).getTime()));
    const [clash] = await tx`select 1 from bf_bookings where workspace_id = ${ws} and staff_id = ${staffId} and status = 'confirmed'
      and id <> ${id} and starts_at < ${end} and ends_at > ${start}`;
    if (clash) return { error: "That time overlaps another booking for this person." };
    const [sv] = await tx`select s.id, s.name, s.duration_min, s.capacity from bf_bookings b join bf_services s on s.id = b.service_id where b.id = ${id}`;
    if (sv) {
      const svc = { ...(sv as unknown as Omit<Svc, "needs">), needs: await serviceNeeds(sv.id as string, tx) } as Svc;
      const rows = await bookingsNear(tx, ws, new Date(start.getTime() - 86400_000), new Date(end.getTime() + 86400_000));
      if (resBusy(rows, svc, id).some((x) => x.openStart !== start.getTime() && start < x.end && end > x.start)) {
        return { error: `No free ${svc.needs.map((n) => n.name).join(" / ")} at that time.` };
      }
    }
    await tx`update bf_bookings set starts_at = ${start}, ends_at = ${end}, staff_id = ${staffId}, reschedule_count = reschedule_count + 1 where id = ${id}`;
    await queueFor(tx, id, "moved");
    return { ok: true as const };
  });
}

/** Marks a past booking as a no-show (or back to attended). */
export async function setNoShow(ws: string, id: string, noShow: boolean) {
  if (!isUuid(id)) return { error: "Booking not found." };
  const [b] = await sql()`update bf_bookings set status = ${noShow ? "no_show" : "confirmed"}
    where id = ${id} and workspace_id = ${ws} and starts_at < now() and status = ${noShow ? "confirmed" : "no_show"} returning id`;
  return b ? { ok: true as const } : { error: "Only past bookings can be marked." };
}

// ---------- Customers ----------

export type Customer = { id: string; email: string; name: string; notes: string; bookings: number; upcoming: number; no_shows: number; cancelled: number; last_at: Date | null };

export async function listCustomers(ws: string, q = "") {
  const query = q.trim().slice(0, 100);
  const like = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await sql()`select c.id, c.email, c.name, c.notes,
      count(b.id)::int as bookings,
      count(b.id) filter (where b.status = 'confirmed' and b.starts_at > now())::int as upcoming,
      count(b.id) filter (where b.status = 'no_show')::int as no_shows,
      count(b.id) filter (where b.status = 'cancelled')::int as cancelled,
      max(b.starts_at) as last_at
    from bf_customers c left join bf_bookings b on b.workspace_id = c.workspace_id and lower(b.customer_email) = c.email
    where c.workspace_id = ${ws} and (${query} = '' or c.name ilike ${like} or c.email ilike ${like})
    group by c.id order by last_at desc nulls last limit 300`;
  return rows as unknown as Customer[];
}

export async function getCustomer(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [c] = await sql()`select id, email, name, notes from bf_customers where id = ${id} and workspace_id = ${ws}`;
  if (!c) return null;
  const history = await sql()`select b.*, s.color, st.name as staff_name from bf_bookings b
      left join bf_services s on s.id = b.service_id left join bf_staff st on st.id = b.staff_id
    where b.workspace_id = ${ws} and lower(b.customer_email) = ${c.email} order by b.starts_at desc`;
  return { customer: c as unknown as { id: string; email: string; name: string; notes: string }, history: history as unknown as Booking[] };
}

export async function saveCustomerNotes(ws: string, id: string, notes: string) {
  if (!isUuid(id)) return;
  await sql()`update bf_customers set notes = ${clean(notes, 2000)} where id = ${id} and workspace_id = ${ws}`;
}

export async function customerIdByEmail(ws: string, email: string) {
  const [c] = await sql()`select id from bf_customers where workspace_id = ${ws} and email = ${email.toLowerCase()}`;
  return (c?.id as string | undefined) ?? null;
}

/** Calendar file (.ics) so customers can add the appointment to their own calendar. */
export function icsFor(b: Booking & { business_name: string }) {
  const stamp = (d: Date) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BookFlow//EN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${b.id}@bookflow`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(b.starts_at)}`, `DTEND:${stamp(b.ends_at)}`,
    `SEQUENCE:${b.reschedule_count ?? 0}`,
    `SUMMARY:${esc(`${b.service_name} with ${b.staff_name ?? b.business_name}`)}`,
    `STATUS:${b.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

// ---------- G9: suggestions ----------

/** Every free start (ISO) for a service in the next `days` business days. */
async function freeTimes(wsId: string, svc: Svc, staffId?: string, excludeId?: string, days = 14) {
  const { settings, cals, off, rules } = await context(wsId, staffId);
  const today = wallDate(new Date(), settings.timezone);
  const count = Math.min(days, settings.horizon_days + 1);
  const rows = await bookingsNear(sql(), wsId, zonedToUtc(addDays(today, -1), 0, settings.timezone), zonedToUtc(addDays(today, count + 1), 0, settings.timezone));
  const busy = busyAll(rows, svc, cals, excludeId);
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(...staffSlotsForDay(addDays(today, i), svc.duration_min, cals, busy, off, rules).map((s) => s.start.toISOString()));
  return out;
}

/** Three suggested times: the soonest, or the closest to a wanted time (same time of day first). */
export async function publicSuggest(wsId: string, serviceId: string, staffId?: string, targetIso?: string) {
  const svc = await activeService(wsId, serviceId);
  if (!svc) return [];
  const t = targetIso ? Date.parse(targetIso) : Number.NaN;
  return nearestSlots(await freeTimes(wsId, svc, staffId || undefined), 3, Number.isNaN(t) ? undefined : t);
}

/** Rebooking from the change page: the free times closest to the current booking. */
export async function rescheduleSuggest(token: string) {
  const b = await bookingByToken(token);
  if (!b || !b.service_id || b.status !== "confirmed" || !canChangeOnline(new Date(b.starts_at), b.cancel_hours)) return [];
  const svc = await activeService(b.workspace_id, b.service_id);
  if (!svc) return [];
  return nearestSlots(await freeTimes(b.workspace_id, svc, undefined, b.id), 3, new Date(b.starts_at).getTime());
}

/** One suggested time per customer due to rebook: closest to their usual weekday and time. */
export async function suggestFor(ws: string, serviceId: string, usual: Date) {
  const svc = await activeService(ws, serviceId);
  if (!svc) return null;
  let target = usual.getTime();
  while (target < Date.now()) target += 7 * 86_400_000; // same weekday and time, from now on
  return nearestSlots(await freeTimes(ws, svc, undefined, undefined, 21), 1, target)[0] ?? null;
}
