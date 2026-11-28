import "server-only";
import { slaState } from "./sla.ts";
import { insertAttachments, removeStored, storeUploads, type Attachment, type Upload } from "./files.ts";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { PRIORITIES, STATUSES, type Priority, type Status } from "./schema.ts";
import { newToken } from "./seed.ts";
import { notify } from "./alerts.ts";
import { CATEGORY_LABEL, classify, isCategory } from "./insight-rules.ts";
import { getSla, ruleFor } from "./settings.ts";

/** Every query is scoped to the signed-in workspace. */

export type Ticket = {
  category: string | null;
  id: string;
  workspace_id: string;
  number: number;
  subject: string;
  status: Status;
  priority: Priority;
  channel: string;
  customer_name: string;
  customer_email: string;
  assignee_id: string | null;
  assignee_name: string | null;
  tags: string[];
  public_token: string;
  created_at: Date;
  updated_at: Date;
  first_response_at: Date | null;
  solved_at: Date | null;
  escalated_at?: Date | null;
  reopened_count?: number;
  rating?: number | null;
  rating_comment?: string;
  last_body?: string;
  messages_count?: number;
};

export type { Attachment } from "./files.ts";
export type Message = {
  id: number;
  kind: "customer" | "reply" | "note" | "event";
  author_id: string | null;
  author_name: string;
  body: string;
  created_at: Date;
};

export { SLA_HOURS, slaState } from "./sla.ts";

export const VIEWS = {
  open: "Open",
  mine: "Assigned to me",
  unassigned: "Unassigned",
  urgent: "Urgent",
  pending: "Pending",
  solved: "Solved",
  all: "All tickets",
} as const;
export type View = keyof typeof VIEWS;
export const isView = (v: unknown): v is View => typeof v === "string" && v in VIEWS;

const isStatus = (s: unknown): s is Status => STATUSES.includes(s as Status);
export const isPriority = (s: unknown): s is Priority => PRIORITIES.includes(s as Priority);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);

export async function viewCounts(ws: string, me: string): Promise<Record<View, number>> {
  const [r] = await sql()`select
      count(*) filter (where status = 'open')::int as open,
      count(*) filter (where status in ('open','pending') and assignee_id = ${me})::int as mine,
      count(*) filter (where status in ('open','pending') and assignee_id is null)::int as unassigned,
      count(*) filter (where status in ('open','pending') and priority = 'urgent')::int as urgent,
      count(*) filter (where status = 'pending')::int as pending,
      count(*) filter (where status in ('solved','closed'))::int as solved,
      count(*)::int as all
    from hd_tickets where workspace_id = ${ws}`;
  return r as unknown as Record<View, number>;
}

export async function listTickets(ws: string, me: string, opts: { view?: View; q?: string; sort?: string; category?: string; tag?: string }) {
  const db = sql();
  const category = isCategory(opts.category) ? opts.category : null;
  const tag = opts.tag?.trim().slice(0, 40) || null;
  const view = opts.view ?? "open";
  const q = opts.q?.trim().slice(0, 100) ?? "";
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const num = /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : null;
  const where = {
    open: db`t.status = 'open'`,
    mine: db`t.status in ('open','pending') and t.assignee_id = ${me}`,
    unassigned: db`t.status in ('open','pending') and t.assignee_id is null`,
    urgent: db`t.status in ('open','pending') and t.priority = 'urgent'`,
    pending: db`t.status = 'pending'`,
    solved: db`t.status in ('solved','closed')`,
    all: db`true`,
  }[view];
  const order =
    opts.sort === "oldest"
      ? db`t.updated_at asc`
      : opts.sort === "priority"
        ? db`array_position(array['urgent','high','normal','low'], t.priority), t.updated_at desc`
        : db`t.updated_at desc`;
  const rows = await db`
    select t.*, u.name as assignee_name,
      (select body from hd_messages m where m.ticket_id = t.id and m.kind in ('customer','reply') order by created_at desc, id desc limit 1) as last_body,
      (select count(*)::int from hd_messages m where m.ticket_id = t.id and m.kind <> 'event') as messages_count
    from hd_tickets t left join core_users u on u.id = t.assignee_id
    where t.workspace_id = ${ws} and ${where}
      and (${q} = '' or t.subject ilike ${like} or t.customer_name ilike ${like} or t.customer_email ilike ${like}
           or t.number = ${num} or exists (select 1 from hd_messages m where m.ticket_id = t.id and m.body ilike ${like}))
      and (${category}::text is null or t.category = ${category})
      and (${tag}::text is null or ${tag} = any(t.tags))
    order by ${order}
    limit 200`;
  return rows as unknown as Ticket[];
}

export async function getTicket(ws: string, number: number) {
  if (!Number.isInteger(number)) return null;
  const [t] = await sql()`select t.*, u.name as assignee_name
    from hd_tickets t left join core_users u on u.id = t.assignee_id
    where t.workspace_id = ${ws} and t.number = ${number}`;
  if (!t) return null;
  const messages = await sql()`select id, kind, author_id, author_name, body, created_at
    from hd_messages where ticket_id = ${t.id} order by created_at, id`;
  const files = await sql()`select id, message_id, name, mime, size_bytes from hd_attachments where ticket_id = ${t.id} order by created_at`;
  return { ticket: t as unknown as Ticket, messages: messages as unknown as Message[], files: files as unknown as Attachment[] };
}

export async function members(ws: string) {
  const rows = await sql()`select u.id, u.name, u.email, m.role,
      (select count(*)::int from hd_tickets t where t.assignee_id = u.id and t.workspace_id = ${ws} and t.status in ('open','pending')) as open_count,
      (select count(*)::int from hd_tickets t where t.assignee_id = u.id and t.workspace_id = ${ws} and t.solved_at > now() - interval '7 days') as solved_week
    from core_members m join core_users u on u.id = m.user_id
    where m.workspace_id = ${ws} order by u.name`;
  return rows as unknown as { id: string; name: string; email: string; role: string; open_count: number; solved_week: number }[];
}

async function isMember(ws: string, userId: string) {
  if (!UUID.test(userId)) return false;
  const [m] = await sql()`select 1 from core_members where workspace_id = ${ws} and user_id = ${userId}`;
  return !!m;
}

export function validateNew(input: { subject: string; body: string; name: string; email: string }) {
  const subject = clean(input.subject, 160);
  const body = clean(input.body, 10_000);
  const name = clean(input.name, 80);
  const email = clean(input.email, 160).toLowerCase();
  if (!subject) return { error: "Please add a subject." } as const;
  if (body.length < 5) return { error: "Please describe the problem." } as const;
  if (!name) return { error: "Please add the customer's name." } as const;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." } as const;
  return { subject, body, name, email } as const;
}

export async function createTicket(
  ws: string,
  input: { subject: string; body: string; name: string; email: string; priority?: string; channel: "web" | "email" | "manual"; assignee?: string | null; category?: string },
  uploads: Upload[] = [],
) {
  const v = validateNew(input);
  if ("error" in v) return { error: v.error as string };
  const up = await storeUploads(ws, uploads);
  if ("error" in up) return { error: up.error };
  const priority = isPriority(input.priority) ? input.priority : "normal";
  const chosen = input.assignee && (await isMember(ws, input.assignee)) ? input.assignee : null;
  // G6: category stored on the ticket (chosen, or read from the text); with no assignee, the category's auto-assign rule applies.
  const category = isCategory(input.category) ? input.category : classify(`${v.subject} ${v.body}`);
  const rule = chosen ? null : await ruleFor(ws, category);
  const assignee = chosen ?? rule?.id ?? null;
  const token = newToken();
  const number = await sql().begin(async (tx) => {
    // Lock the workspace's ticket rows so two new tickets never get the same number.
    await tx`select pg_advisory_xact_lock(hashtext(${ws}))`;
    const [n] = await tx`select coalesce(max(number), 1000) + 1 as next from hd_tickets where workspace_id = ${ws}`;
    const [t] = await tx`insert into hd_tickets
      (workspace_id, number, subject, priority, channel, customer_name, customer_email, assignee_id, public_token, category)
      values (${ws}, ${n.next}, ${v.subject}, ${priority}, ${input.channel}, ${v.name}, ${v.email}, ${assignee}, ${token}, ${category})
      returning id, number`;
    const [m] = await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_name, body)
      values (${t.id}, ${ws}, 'customer', ${v.name}, ${v.body}) returning id`;
    if (rule) {
      await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body)
        values (${t.id}, ${ws}, 'event', null, 'Assignment rule', ${`assigned it to ${rule.name} (rule for ${CATEGORY_LABEL[category]})`})`;
      await notify(tx, ws, rule.id, { number: t.number as number, kind: "assigned", body: `#${t.number} “${v.subject}” was assigned to you by the ${CATEGORY_LABEL[category]} rule.` });
    }
    await insertAttachments(tx, ws, t.id as string, Number(m.id), up.stored);
    // One profile per email: created on the first ticket, kept up to date afterwards.
    await tx`insert into hd_customers (workspace_id, email, name) values (${ws}, ${v.email}, ${v.name})
      on conflict (workspace_id, email) do nothing`;
    return t.number as number;
  }).catch(async (e) => {
    await removeStored(up.stored);
    throw e;
  });
  return { number, token };
}

export async function addMessage(
  ws: string,
  user: { id: string; name: string },
  number: number,
  input: { body: string; kind: "reply" | "note"; status?: string },
  uploads: Upload[] = [],
) {
  const body = clean(input.body, 10_000);
  if (!body) return { error: "Write a message first." };
  const found = await getTicket(ws, number);
  if (!found) return { error: "Ticket not found." };
  const t = found.ticket;
  const status = isStatus(input.status) ? input.status : null;
  const up = await storeUploads(ws, uploads);
  if ("error" in up) return { error: up.error };
  await sql().begin(async (tx) => {
    const [m] = await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body)
      values (${t.id}, ${ws}, ${input.kind}, ${user.id}, ${user.name}, ${body}) returning id`;
    await insertAttachments(tx, ws, t.id, Number(m.id), up.stored);
    if (input.kind === "reply") {
      await tx`update hd_tickets set first_response_at = coalesce(first_response_at, now()),
        assignee_id = coalesce(assignee_id, ${user.id}) where id = ${t.id}`;
    }
    if (status && status !== t.status) await setStatus(tx, t, status, user);
    await tx`update hd_tickets set updated_at = now() where id = ${t.id}`;
  }).catch(async (e) => {
    await removeStored(up.stored);
    throw e;
  });
  return { ok: true as const };
}

type Tx = TransactionSql<Record<string, unknown>>;

async function setStatus(tx: Tx, t: Ticket, status: Status, user: { id: string; name: string }) {
  const reopened = (t.status === "solved" || t.status === "closed") && (status === "open" || status === "pending");
  await tx`update hd_tickets set status = ${status}, reopened_count = reopened_count + ${reopened ? 1 : 0},
    solved_at = ${status === "solved" || status === "closed" ? new Date() : null} where id = ${t.id}`;
  await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body)
    values (${t.id}, ${t.workspace_id}, 'event', ${user.id}, ${user.name}, ${`changed status to ${status}`})`;
}

export async function updateTicket(
  ws: string,
  user: { id: string; name: string },
  number: number,
  patch: { status?: string; priority?: string; assignee?: string; tags?: string; category?: string },
) {
  const found = await getTicket(ws, number);
  if (!found) return { error: "Ticket not found." };
  const t = found.ticket;
  // Check the new assignee before the transaction: never query outside a running transaction.
  const assigneeTo = patch.assignee === undefined ? undefined : patch.assignee === "" ? null : patch.assignee;
  const assigneeOk = assigneeTo === undefined || assigneeTo === null || (await isMember(ws, assigneeTo));
  const db = sql();
  await db.begin(async (tx) => {
    const event = (text: string) =>
      tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body)
        values (${t.id}, ${ws}, 'event', ${user.id}, ${user.name}, ${text})`;
    if (isStatus(patch.status) && patch.status !== t.status) await setStatus(tx, t, patch.status, user);
    if (isPriority(patch.priority) && patch.priority !== t.priority) {
      await tx`update hd_tickets set priority = ${patch.priority} where id = ${t.id}`;
      await event(`changed priority to ${patch.priority}`);
    }
    if (assigneeTo !== undefined && assigneeOk) {
      const to = assigneeTo;
      if (to !== t.assignee_id) {
        await tx`update hd_tickets set assignee_id = ${to} where id = ${t.id}`;
        const [u] = to ? await tx`select name from core_users where id = ${to}` : [];
        await event(to ? `assigned the ticket to ${u?.name}` : "unassigned the ticket");
        if (to && to !== user.id)
          await notify(tx, ws, to, { number: t.number, kind: "assigned", body: `${user.name} assigned #${t.number} “${t.subject}” to you.` });
      }
    }
    if (isCategory(patch.category) && patch.category !== t.category) {
      await tx`update hd_tickets set category = ${patch.category} where id = ${t.id}`;
      await event(`changed category to ${CATEGORY_LABEL[patch.category]}`);
    }
    if (patch.tags !== undefined) {
      const tags = [...new Set(patch.tags.split(",").map((x) => x.trim().toLowerCase().replace(/[^a-z0-9-]/g, "")).filter(Boolean))].slice(0, 8);
      await tx`update hd_tickets set tags = ${tags} where id = ${t.id}`;
    }
    await tx`update hd_tickets set updated_at = now() where id = ${t.id}`;
  });
  return { ok: true as const };
}

// ---------- Customer side (secret link, no sign-in) ----------

export async function ticketByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [t] = await sql()`select t.id, t.workspace_id, t.number, t.subject, t.status, t.customer_name, t.created_at, t.assignee_id,
      t.rating, t.rating_comment, w.name as workspace_name
    from hd_tickets t join core_workspaces w on w.id = t.workspace_id where t.public_token = ${token}`;
  if (!t) return null;
  // Customers never see internal notes, nor files attached to them.
  const messages = await sql()`select id, kind, author_name, body, created_at from hd_messages
    where ticket_id = ${t.id} and kind in ('customer','reply') order by created_at, id`;
  const files = await sql()`select a.id, a.message_id, a.name, a.mime, a.size_bytes from hd_attachments a
    join hd_messages m on m.id = a.message_id where a.ticket_id = ${t.id} and m.kind in ('customer','reply') order by a.created_at`;
  return {
    files: files as unknown as Attachment[],
    ticket: t as unknown as {
      id: string; workspace_id: string; number: number; subject: string; status: Status; customer_name: string; created_at: Date;
      workspace_name: string; assignee_id: string | null; rating: number | null; rating_comment: string;
    },
    messages: messages as unknown as Message[],
  };
}

export async function customerReply(token: string, bodyIn: string, uploads: Upload[] = []) {
  const body = clean(bodyIn, 10_000);
  if (body.length < 2) return { error: "Please write a message." };
  const found = await ticketByToken(token);
  if (!found) return { error: "This link is not valid." };
  const t = found.ticket;
  const up = await storeUploads(t.workspace_id, uploads);
  if ("error" in up) return { error: up.error };
  await sql().begin(async (tx) => {
    const [m] = await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_name, body)
      values (${t.id}, ${t.workspace_id}, 'customer', ${t.customer_name}, ${body}) returning id`;
    await insertAttachments(tx, t.workspace_id, t.id, Number(m.id), up.stored);
    // A customer reply re-opens the ticket (counted for the reopen rate when it was solved or closed).
    const wasDone = t.status === "solved" || t.status === "closed";
    await tx`update hd_tickets set status = 'open', solved_at = null, updated_at = now(),
      reopened_count = reopened_count + ${wasDone ? 1 : 0} where id = ${t.id}`;
    if (wasDone)
      await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_name, body)
        values (${t.id}, ${t.workspace_id}, 'event', ${t.customer_name}, 're-opened the ticket by replying')`;
    await notify(tx, t.workspace_id, t.assignee_id, {
      number: t.number, kind: "customer_reply",
      body: `${t.customer_name} replied on #${t.number} “${t.subject}”${wasDone ? " and re-opened it" : ""}.`,
    });
  });
  return { ok: true as const };
}

/** Customer rating (1–5) after the ticket is solved. Once per ticket. */
export async function rateTicket(token: string, ratingIn: number, commentIn: string) {
  const rating = Math.round(Number(ratingIn));
  if (!(rating >= 1 && rating <= 5)) return { error: "Please choose a rating from 1 to 5." };
  const found = await ticketByToken(token);
  if (!found) return { error: "This link is not valid." };
  const t = found.ticket;
  if (t.status !== "solved" && t.status !== "closed") return { error: "You can rate us once your request is solved." };
  const comment = clean(commentIn, 1000);
  const done = await sql().begin(async (tx) => {
    const [hit] = await tx`update hd_tickets set rating = ${rating}, rating_comment = ${comment}, rated_at = now()
      where id = ${t.id} and rating is null returning id`;
    if (!hit) return false;
    await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_name, body)
      values (${t.id}, ${t.workspace_id}, 'event', ${t.customer_name}, ${`rated the support ${rating}/5${comment ? `: “${comment}”` : ""}`})`;
    await notify(tx, t.workspace_id, t.assignee_id, { number: t.number, kind: "rating", body: `${t.customer_name} rated #${t.number} ${rating}/5${comment ? `: “${comment.slice(0, 120)}”` : ""}.` });
    return true;
  });
  return done ? { ok: true as const } : { error: "You have already rated this request. Thank you!" };
}

export async function workspaceForForm(wsId: string) {
  if (!UUID.test(wsId)) return null;
  const [w] = await sql()`select id, name from core_workspaces where id = ${wsId} and app = 'helpdesk'`;
  return (w ?? null) as { id: string; name: string } | null;
}

// ---------- Saved replies ----------

export async function listReplies(ws: string) {
  const rows = await sql()`select id, title, body from hd_replies where workspace_id = ${ws} order by title`;
  return rows as unknown as { id: string; title: string; body: string }[];
}

export async function saveReply(ws: string, title: string, body: string) {
  const t = clean(title, 80);
  const b = clean(body, 5000);
  if (!t || !b) return { error: "A saved reply needs a title and text." };
  await sql()`insert into hd_replies (workspace_id, title, body) values (${ws}, ${t}, ${b})`;
  return { ok: true as const };
}

export async function deleteReply(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from hd_replies where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Overview numbers ----------

export async function overview(ws: string) {
  const db = sql();
  const [k] = await db`select
      count(*) filter (where status = 'open')::int as open,
      count(*) filter (where status in ('open','pending') and assignee_id is null)::int as unassigned,
      count(*) filter (where status in ('solved','closed') and solved_at > now() - interval '7 days')::int as solved_week,
      count(*) filter (where created_at > now() - interval '7 days')::int as new_week,
      avg(extract(epoch from (first_response_at - created_at)) / 3600) filter (where first_response_at is not null) as avg_first_h
    from hd_tickets where workspace_id = ${ws}`;
  const days = await db`select d::date as day,
      (select count(*)::int from hd_tickets t where t.workspace_id = ${ws} and t.created_at::date = d::date) as created,
      (select count(*)::int from hd_tickets t where t.workspace_id = ${ws} and t.solved_at::date = d::date) as solved
    from generate_series(current_date - 13, current_date, interval '1 day') d order by d`;
  const byPriority = await db`select priority, count(*)::int as n from hd_tickets
    where workspace_id = ${ws} and status in ('open','pending') group by priority`;
  const open = await db`select priority, created_at, first_response_at, status from hd_tickets
    where workspace_id = ${ws} and status in ('open','pending') and first_response_at is null`;
  const hours = await getSla(ws);
  const overdue = (open as unknown as Ticket[]).filter((t) => slaState(t, Date.now(), hours)?.overdue).length;
  // Customer feedback and quality, last 30 days.
  const [q] = await db`select
      count(rating) filter (where rated_at > now() - interval '30 days')::int as ratings,
      avg(rating) filter (where rated_at > now() - interval '30 days') as avg_rating,
      count(*) filter (where rated_at > now() - interval '30 days' and rating >= 4)::int as satisfied,
      count(*) filter (where (solved_at is not null or reopened_count > 0) and created_at > now() - interval '30 days')::int as finished,
      count(*) filter (where reopened_count > 0 and created_at > now() - interval '30 days')::int as reopened,
      count(*) filter (where escalated_at > now() - interval '7 days')::int as escalated_week
    from hd_tickets where workspace_id = ${ws}`;
  const comments = await db`select number, customer_name, rating, rating_comment, rated_at from hd_tickets
    where workspace_id = ${ws} and rating is not null order by rated_at desc limit 5`;
  return {
    ratings: q.ratings as number,
    avgRating: q.avg_rating === null ? null : Number(q.avg_rating),
    satisfied: q.satisfied as number,
    finished: q.finished as number,
    reopened: q.reopened as number,
    escalatedWeek: q.escalated_week as number,
    recentRatings: comments as unknown as { number: number; customer_name: string; rating: number; rating_comment: string; rated_at: Date }[],
    open: k.open as number,
    unassigned: k.unassigned as number,
    solvedWeek: k.solved_week as number,
    newWeek: k.new_week as number,
    avgFirstHours: k.avg_first_h === null ? null : Number(k.avg_first_h),
    overdue,
    days: days as unknown as { day: Date; created: number; solved: number }[],
    byPriority: Object.fromEntries(byPriority.map((r) => [r.priority, r.n])) as Partial<Record<Priority, number>>,
  };
}

// ---------- Attachments ----------

export async function attachmentForAgent(ws: string, id: string) {
  if (!UUID.test(id)) return null;
  const [f] = await sql()`select name, mime, storage_key from hd_attachments where id = ${id} and workspace_id = ${ws}`;
  return (f ?? null) as { name: string; mime: string; storage_key: string } | null;
}

/** A customer may open files of their own ticket, except files attached to internal notes. */
export async function attachmentForCustomer(token: string, id: string) {
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [f] = await sql()`select a.name, a.mime, a.storage_key from hd_attachments a
    join hd_tickets t on t.id = a.ticket_id join hd_messages m on m.id = a.message_id
    where a.id = ${id} and t.public_token = ${token} and m.kind in ('customer','reply')`;
  return (f ?? null) as { name: string; mime: string; storage_key: string } | null;
}
