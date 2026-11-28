import "server-only";
import { sql } from "@p10/core/db.ts";
import { CATEGORIES, classify, isCategory, type Category } from "./insight-rules.ts";
import type { Priority } from "./schema.ts";
import { SLA_HOURS, isPriority } from "./tickets.ts";

/** G6: reply-time targets, templates, auto-assign rules and stored categories for one workspace. */

export async function getSla(ws: string): Promise<Record<Priority, number>> {
  const [r] = await sql()`select sla_urgent, sla_high, sla_normal, sla_low from hd_settings where workspace_id = ${ws}`;
  return r ? { urgent: r.sla_urgent as number, high: r.sla_high as number, normal: r.sla_normal as number, low: r.sla_low as number } : { ...SLA_HOURS };
}

/** Hours from the form; each 1–336 (two weeks), and a higher priority may not get a longer target than a lower one. */
export async function saveSla(ws: string, input: Record<Priority, unknown>) {
  const h = {} as Record<Priority, number>;
  for (const p of ["urgent", "high", "normal", "low"] as const) {
    const n = Number(input[p]);
    if (!Number.isInteger(n) || n < 1 || n > 336) return { error: "Each target must be a whole number of hours from 1 to 336." };
    h[p] = n;
  }
  if (!(h.urgent <= h.high && h.high <= h.normal && h.normal <= h.low)) return { error: "Targets must not get longer as priority goes up (urgent ≤ high ≤ normal ≤ low)." };
  await sql()`insert into hd_settings (workspace_id, sla_urgent, sla_high, sla_normal, sla_low) values (${ws}, ${h.urgent}, ${h.high}, ${h.normal}, ${h.low})
    on conflict (workspace_id) do update set sla_urgent = excluded.sla_urgent, sla_high = excluded.sla_high, sla_normal = excluded.sla_normal, sla_low = excluded.sla_low`;
  return { ok: true as const };
}

export type Template = { id: string; name: string; subject: string; body: string; priority: Priority; category: Category | null };
export async function listTemplates(ws: string): Promise<Template[]> {
  return (await sql()`select id, name, subject, body, priority, category from hd_templates where workspace_id = ${ws} order by name`) as unknown as Template[];
}
export async function saveTemplate(ws: string, input: { name: string; subject: string; body: string; priority: string; category: string }) {
  const name = input.name.trim().slice(0, 60), subject = input.subject.trim().slice(0, 160), body = input.body.trim().slice(0, 5000);
  if (!name || !subject || !body) return { error: "A template needs a name, a subject and a message." };
  const priority = isPriority(input.priority) ? input.priority : "normal";
  const category = isCategory(input.category) ? input.category : null;
  const [n] = await sql()`select count(*)::int as n from hd_templates where workspace_id = ${ws}`;
  if ((n?.n as number) >= 30) return { error: "Up to 30 templates per workspace." };
  try {
    await sql()`insert into hd_templates (workspace_id, name, subject, body, priority, category) values (${ws}, ${name}, ${subject}, ${body}, ${priority}, ${category})`;
  } catch {
    return { error: "A template with that name already exists." };
  }
  return { ok: true as const };
}
export async function deleteTemplate(ws: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await sql()`delete from hd_templates where id = ${id} and workspace_id = ${ws}`;
}

export async function listRules(ws: string): Promise<Partial<Record<Category, string>>> {
  const rows = await sql()`select r.category, r.assignee_id from hd_assign_rules r join core_members m on m.user_id = r.assignee_id and m.workspace_id = r.workspace_id
    where r.workspace_id = ${ws}`;
  return Object.fromEntries(rows.map((r) => [r.category, r.assignee_id])) as Partial<Record<Category, string>>;
}
/** One rule per category: assign new tickets of that category to a team member (empty = no rule). */
export async function setRule(ws: string, category: string, assignee: string) {
  if (!isCategory(category)) return { error: "Unknown category." };
  if (!assignee) { await sql()`delete from hd_assign_rules where workspace_id = ${ws} and category = ${category}`; return { ok: true as const }; }
  const [m] = await sql()`select 1 from core_members where workspace_id = ${ws} and user_id = ${assignee} and role <> 'viewer'`;
  if (!m) return { error: "Choose someone on the team who can reply (not a viewer)." };
  await sql()`insert into hd_assign_rules (workspace_id, category, assignee_id) values (${ws}, ${category}, ${assignee})
    on conflict (workspace_id, category) do update set assignee_id = excluded.assignee_id`;
  return { ok: true as const };
}
/** The person a new ticket of this category goes to, if the rule still points at a member who can reply. */
export async function ruleFor(ws: string, category: Category): Promise<{ id: string; name: string } | null> {
  const [r] = await sql()`select u.id, u.name from hd_assign_rules r join core_members m on m.user_id = r.assignee_id and m.workspace_id = r.workspace_id
    join core_users u on u.id = r.assignee_id where r.workspace_id = ${ws} and r.category = ${category} and m.role <> 'viewer'`;
  return r ? { id: r.id as string, name: r.name as string } : null;
}

/** Tickets from before categories were stored get one from the built-in classifier (subject + first message). */
export async function backfillCategories(ws: string) {
  const rows = await sql()`select t.id, t.subject, (select body from hd_messages m where m.ticket_id = t.id and m.kind = 'customer' order by m.created_at limit 1) as body
    from hd_tickets t where t.workspace_id = ${ws} and t.category is null limit 200`;
  for (const r of rows) await sql()`update hd_tickets set category = ${classify(`${r.subject} ${r.body ?? ""}`)} where id = ${r.id}`;
}
export async function categoryCounts(ws: string) {
  const rows = await sql()`select category, count(*)::int as n from hd_tickets where workspace_id = ${ws} and status in ('open','pending') and category is not null group by category`;
  const by = new Map(rows.map((r) => [r.category as string, r.n as number]));
  return CATEGORIES.filter((c) => by.has(c)).map((c) => ({ category: c, count: by.get(c)! }));
}
export async function topTags(ws: string) {
  return (await sql()`select t as tag, count(*)::int as n from hd_tickets, unnest(tags) as t where workspace_id = ${ws} and status in ('open','pending')
    group by t order by n desc, t limit 12`) as unknown as { tag: string; n: number }[];
}
