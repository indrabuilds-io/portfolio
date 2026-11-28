import "server-only";
import { sql } from "@p10/core/db.ts";
import { suggestFor } from "./booking.ts";
import { QUESTION_KINDS, parseOptions, rebookDue, type Visit } from "./g9-rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);

// ---------- Booking-form questions ----------

export async function addQuestion(ws: string, v: { label: string; kind: string; options: string; required: boolean; serviceId: string }) {
  const label = clean(v.label, 120);
  if (!label) return { error: "Write the question." };
  const kind = Object.hasOwn(QUESTION_KINDS, v.kind) ? v.kind : "text";
  const options = kind === "choice" ? parseOptions(v.options) : [];
  if (kind === "choice" && options.length < 2) return { error: "Give at least two options, separated by commas." };
  let serviceId: string | null = null;
  if (v.serviceId) {
    if (!isUuid(v.serviceId)) return { error: "Service not found." };
    const [s] = await sql()`select id from bf_services where id = ${v.serviceId} and workspace_id = ${ws}`;
    if (!s) return { error: "Service not found." };
    serviceId = s.id as string;
  }
  const [{ n }] = await sql()`select count(*)::int as n from bf_questions where workspace_id = ${ws}`;
  if ((n as number) >= 20) return { error: "Up to 20 questions. Short forms get more bookings." };
  await sql()`insert into bf_questions (workspace_id, service_id, label, kind, options, required, position)
    values (${ws}, ${serviceId}, ${label}, ${kind}, ${options}, ${v.required}, ${n as number})`;
  return { ok: true as const };
}

export async function deleteQuestion(ws: string, id: string) {
  if (isUuid(id)) await sql()`delete from bf_questions where id = ${id} and workspace_id = ${ws}`;
}

export async function moveQuestion(ws: string, id: string, dir: number) {
  if (!isUuid(id)) return;
  const rows = await sql()`select id from bf_questions where workspace_id = ${ws} order by position, created_at`;
  const ids = rows.map((r) => r.id as string);
  const i = ids.indexOf(id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  await sql().begin(async (tx) => {
    for (const [p, q] of ids.entries()) await tx`update bf_questions set position = ${p} where id = ${q}`;
  });
}

// ---------- Resources ----------

export type Resource = { id: string; name: string; kind: "room" | "equipment"; quantity: number; active: boolean; services: string[] };

export async function listResources(ws: string) {
  const rows = await sql()`select r.id, r.name, r.kind, r.quantity, r.active,
      coalesce(array_agg(s.name order by s.name) filter (where s.id is not null), '{}') as services
    from bf_resources r left join bf_service_resources sr on sr.resource_id = r.id left join bf_services s on s.id = sr.service_id
    where r.workspace_id = ${ws} group by r.id order by r.kind, r.name`;
  return rows as unknown as Resource[];
}

export async function saveResource(ws: string, v: { id?: string; name: string; kind: string; quantity: string }) {
  const name = clean(v.name, 60);
  if (!name) return { error: "Name it, e.g. “Room 1” or “Massage table”." };
  const kind = v.kind === "equipment" ? "equipment" : "room";
  const q = Number(v.quantity || 1);
  if (!Number.isInteger(q) || q < 1 || q > 50) return { error: "How many: a whole number from 1 to 50." };
  const [dup] = await sql()`select id from bf_resources where workspace_id = ${ws} and lower(name) = lower(${name}) and id <> ${isUuid(v.id) ? v.id : "00000000-0000-0000-0000-000000000000"}`;
  if (dup) return { error: "You already have one with that name." };
  if (isUuid(v.id)) await sql()`update bf_resources set name = ${name}, kind = ${kind}, quantity = ${q} where id = ${v.id} and workspace_id = ${ws}`;
  else await sql()`insert into bf_resources (workspace_id, name, kind, quantity) values (${ws}, ${name}, ${kind}, ${q})`;
  return { ok: true as const };
}

export async function toggleResource(ws: string, id: string) {
  if (isUuid(id)) await sql()`update bf_resources set active = not active where id = ${id} and workspace_id = ${ws}`;
}

/** Which resources a service needs. Only this workspace's resources are kept. */
export async function setServiceNeeds(ws: string, serviceId: string, resourceIds: string[]) {
  if (!isUuid(serviceId)) return { error: "Service not found." };
  const ids = resourceIds.filter(isUuid);
  return sql().begin(async (tx) => {
    const [s] = await tx`select id from bf_services where id = ${serviceId} and workspace_id = ${ws}`;
    if (!s) return { error: "Service not found." };
    await tx`delete from bf_service_resources where service_id = ${serviceId}`;
    if (ids.length) await tx`insert into bf_service_resources (service_id, resource_id)
      select ${serviceId}, id from bf_resources where workspace_id = ${ws} and id = any(${ids}::uuid[])`;
    return { ok: true as const };
  });
}

export async function needsByService(ws: string) {
  const rows = await sql()`select sr.service_id, sr.resource_id from bf_service_resources sr join bf_services s on s.id = sr.service_id where s.workspace_id = ${ws}`;
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.service_id as string, [...(m.get(r.service_id as string) ?? []), r.resource_id as string]);
  return m;
}

// ---------- Rebooking suggestions ----------

/** Customers due to rebook (their usual gap has passed, nothing booked), each with one suggested free time. */
export async function rebookList(ws: string, limit = 6) {
  const rows = await sql()`select lower(customer_email) as email, customer_name as name, service_id, service_name, starts_at
    from bf_bookings where workspace_id = ${ws} and status = 'confirmed' and starts_at > now() - interval '400 days' order by starts_at`;
  const visits: Visit[] = [];
  const upcoming = new Set<string>();
  for (const r of rows) {
    const start = new Date(r.starts_at as Date);
    if (start > new Date()) upcoming.add(`${r.email}|${r.service_id}`);
    else visits.push({ email: r.email as string, name: r.name as string, service_id: r.service_id as string | null, service_name: r.service_name as string, start });
  }
  const due = rebookDue(visits, upcoming).slice(0, limit);
  return Promise.all(due.map(async (d) => ({ ...d, suggested: await suggestFor(ws, d.service_id, d.last) })));
}
