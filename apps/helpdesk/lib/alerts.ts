import "server-only";
import type { TransactionSql } from "postgres";
import { sql, type Sql } from "@p10/core/db.ts";
import { allow } from "@p10/core/limit.ts";
import { slaState, type Ticket } from "./tickets.ts";
import { mutedUsers } from "@p10/core/notify.ts";
import { getSla } from "./settings.ts";

/** In-app notifications and the escalation rule. */

type Db = Sql | TransactionSql<Record<string, unknown>>;
export type NotifyKind = "escalated" | "assigned" | "customer_reply" | "rating";

/** Notify one person, or every member of the workspace when `to` is null (e.g. an unassigned ticket). */
export async function notify(db: Db, ws: string, to: string | null, n: { number: number; kind: NotifyKind; body: string; except?: string }) {
  const users = to
    ? [to]
    : (await db`select user_id from core_members where workspace_id = ${ws}`).map((r) => r.user_id as string);
  const muted = await mutedUsers(db as never, "helpdesk", users, n.kind); // Preferences → "Notify me about"
  for (const u of users) {
    if (u === n.except || muted.has(u)) continue;
    await db`insert into hd_notifications (workspace_id, user_id, ticket_number, kind, body)
      values (${ws}, ${u}, ${n.number}, ${n.kind}, ${n.body.slice(0, 300)})`;
  }
}

export async function unreadCount(ws: string, user: string) {
  const [r] = await sql()`select count(*)::int as n from hd_notifications where workspace_id = ${ws} and user_id = ${user} and read_at is null`;
  return (r?.n as number) ?? 0;
}

export async function listNotifications(ws: string, user: string) {
  const rows = await sql()`select id, ticket_number, kind, body, created_at, read_at from hd_notifications
    where workspace_id = ${ws} and user_id = ${user} order by created_at desc limit 100`;
  return rows as unknown as { id: number; ticket_number: number | null; kind: NotifyKind; body: string; created_at: Date; read_at: Date | null }[];
}

export async function markRead(ws: string, user: string, id?: number) {
  if (id !== undefined && !Number.isSafeInteger(id)) return null;
  if (id === undefined) {
    await sql()`update hd_notifications set read_at = now() where workspace_id = ${ws} and user_id = ${user} and read_at is null`;
    return null;
  }
  const [r] = await sql()`update hd_notifications set read_at = coalesce(read_at, now())
    where id = ${id} and workspace_id = ${ws} and user_id = ${user} returning ticket_number`;
  return (r?.ticket_number as number | null) ?? null;
}

const fmtTarget = (h: number) => (h === 1 ? "1 hour" : `${h} hours`);
const fmtLate = (min: number) => (min < 60 ? `${min} min` : `${(min / 60).toFixed(min < 600 ? 1 : 0)} h`);

/**
 * Escalation rule: a ticket whose first reply is overdue (SLA breached) is escalated once —
 * marked, logged on the ticket, and the assignee (or the whole team if unassigned) is notified.
 * Runs when the team opens the inbox (at most once a minute per workspace), so no background job is needed.
 */
export async function runEscalations(ws: string, now = Date.now()) {
  if (!allow(`escalate:${ws}`, 1, 60_000)) return 0;
  const hours = await getSla(ws); // the workspace's own targets (Settings)
  const rows = (await sql()`select id, number, subject, priority, created_at, first_response_at, status, assignee_id
    from hd_tickets where workspace_id = ${ws} and status in ('open','pending') and first_response_at is null and escalated_at is null`) as unknown as Ticket[];
  let n = 0;
  for (const t of rows) {
    const sla = slaState(t, now, hours);
    if (!sla?.overdue) continue;
    await sql().begin(async (tx) => {
      // The "escalated_at is null" guard makes this safe if two requests race.
      const [hit] = await tx`update hd_tickets set escalated_at = now() where id = ${t.id} and escalated_at is null returning id`;
      if (!hit) return;
      const why = `first reply is ${fmtLate(sla.minutes)} overdue (target ${fmtTarget(hours[t.priority])} for ${t.priority})`;
      await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body)
        values (${t.id}, ${ws}, 'event', null, 'Escalation rule', ${`escalated the ticket: ${why}`})`;
      await notify(tx, ws, t.assignee_id, { number: t.number, kind: "escalated", body: `#${t.number} “${t.subject}” was escalated: ${why}.` });
      n++;
    });
  }
  return n;
}
