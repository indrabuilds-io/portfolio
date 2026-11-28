import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { message, reminderAt, type MsgKind } from "./insights.ts";

/**
 * The outbox: every message a customer would get (confirmation, reminder, change, cancellation, waitlist).
 * Nothing is sent from here yet: real email is connected at account setup, and the page says so.
 */
type Db = ReturnType<typeof sql> | TransactionSql<Record<string, unknown>>;
const base = () => process.env.P10_URL_BOOKFLOW ?? "http://localhost:9805";

async function bookingInfo(db: Db, bookingId: string) {
  const [b] = await db`select b.id, b.workspace_id, b.customer_name, b.customer_email, b.service_name, b.starts_at, b.token,
      st.name as staff_name, s.business_name, s.timezone
    from bf_bookings b join bf_settings s on s.workspace_id = b.workspace_id left join bf_staff st on st.id = b.staff_id where b.id = ${bookingId}`;
  return b;
}

async function put(db: Db, ws: string, bookingId: string | null, kind: MsgKind, to: string, m: { subject: string; body: string }, after: Date) {
  await db`insert into bf_outbox (workspace_id, booking_id, kind, to_email, subject, body, send_after)
    values (${ws}, ${bookingId}, ${kind}, ${to}, ${m.subject}, ${m.body}, ${after})`;
}

/** Queues the message for a booking event, and keeps reminders in step (a moved or cancelled booking drops its old reminder). */
export async function queueFor(db: Db, bookingId: string, kind: "confirmation" | "moved" | "cancelled") {
  const b = await bookingInfo(db, bookingId);
  if (!b) return;
  const data = {
    customer_name: b.customer_name as string, service_name: b.service_name as string, staff_name: b.staff_name as string | null,
    starts_at: new Date(b.starts_at as Date), link: `${base()}/booking/${b.token}`, business: b.business_name as string, tz: b.timezone as string,
  };
  await db`update bf_outbox set cancelled_at = now() where booking_id = ${bookingId} and kind = 'reminder' and sent_at is null and cancelled_at is null`;
  await put(db, b.workspace_id as string, bookingId, kind, b.customer_email as string, message(kind, data), new Date());
  if (kind !== "cancelled") {
    const at = reminderAt(data.starts_at);
    if (at) await put(db, b.workspace_id as string, bookingId, "reminder", b.customer_email as string, message("reminder", data), at);
  }
}

/** When a booking is cancelled, everyone waiting for that service on that day gets one "a time opened" message. */
export async function notifyWaitlist(db: Db, bookingId: string) {
  const [b] = await db`select b.workspace_id, b.service_id, b.service_name, b.starts_at, s.timezone, s.business_name
    from bf_bookings b join bf_settings s on s.workspace_id = b.workspace_id where b.id = ${bookingId}`;
  if (!b || !b.service_id) return 0;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: b.timezone as string }).format(new Date(b.starts_at as Date));
  const waiting = await db`update bf_waitlist set notified_at = now()
    where workspace_id = ${b.workspace_id} and service_id = ${b.service_id} and day = ${day} and notified_at is null returning name, email`;
  for (const w of waiting) {
    const m = message("waitlist", {
      customer_name: w.name as string, service_name: b.service_name as string, starts_at: new Date(b.starts_at as Date),
      link: `${base()}/book/${b.workspace_id}`, business: b.business_name as string, tz: b.timezone as string,
    });
    await put(db, b.workspace_id as string, null, "waitlist", w.email as string, m, new Date());
  }
  return waiting.length;
}

export type OutboxRow = { id: string; kind: MsgKind; to_email: string; subject: string; body: string; send_after: Date; cancelled_at: Date | null; sent_at: Date | null; created_at: Date };

export async function listOutbox(ws: string, show: "queued" | "all") {
  const rows = await sql()`select id, kind, to_email, subject, body, send_after, cancelled_at, sent_at, created_at from bf_outbox
    where workspace_id = ${ws} and (${show === "all"} or (sent_at is null and cancelled_at is null))
    order by send_after desc limit 300`;
  return rows as unknown as OutboxRow[];
}

export async function joinWaitlist(ws: string, serviceId: string, day: string, name: string, email: string) {
  const n = name.replace(/\u0000/g, "").trim().slice(0, 80);
  const e = email.trim().toLowerCase().slice(0, 160);
  if (!n) return { error: "Please enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "Please enter a valid email." };
  await sql()`insert into bf_waitlist (workspace_id, service_id, day, name, email) values (${ws}, ${serviceId}, ${day}, ${n}, ${e})
    on conflict (workspace_id, service_id, day, email) do nothing`;
  return { ok: true as const };
}

export async function listWaitlist(ws: string) {
  const rows = await sql()`select w.id, to_char(w.day, 'YYYY-MM-DD') as day, w.name, w.email, w.notified_at, s.name as service_name
    from bf_waitlist w join bf_services s on s.id = w.service_id
    where w.workspace_id = ${ws} and w.day >= current_date order by w.day, w.created_at`;
  return rows as unknown as { id: string; day: string; name: string; email: string; notified_at: Date | null; service_name: string }[];
}
