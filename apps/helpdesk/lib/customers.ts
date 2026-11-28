import "server-only";
import { sql } from "@p10/core/db.ts";

/** Customer profiles: one per email per workspace. Ticket history is found by email. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);

export type Customer = {
  id: string; email: string; name: string; company: string; notes: string; created_at: Date;
  tickets: number; open: number; last_at: Date | null;
};

export async function listCustomers(ws: string, q = "") {
  const like = `%${q.trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await sql()`select c.*,
      (select count(*)::int from hd_tickets t where t.workspace_id = c.workspace_id and lower(t.customer_email) = c.email) as tickets,
      (select count(*)::int from hd_tickets t where t.workspace_id = c.workspace_id and lower(t.customer_email) = c.email and t.status in ('open','pending')) as open,
      (select max(t.updated_at) from hd_tickets t where t.workspace_id = c.workspace_id and lower(t.customer_email) = c.email) as last_at
    from hd_customers c where c.workspace_id = ${ws}
      and (${q.trim()} = '' or c.name ilike ${like} or c.email ilike ${like} or c.company ilike ${like})
    order by last_at desc nulls last limit 300`;
  return rows as unknown as Customer[];
}

export async function getCustomer(ws: string, id: string) {
  if (!UUID.test(id)) return null;
  const [c] = await sql()`select * from hd_customers where id = ${id} and workspace_id = ${ws}`;
  if (!c) return null;
  const tickets = await sql()`select number, subject, status, priority, created_at, updated_at, first_response_at, solved_at
    from hd_tickets where workspace_id = ${ws} and lower(customer_email) = ${c.email} order by created_at desc`;
  const replied = tickets.filter((t) => t.first_response_at);
  const avgFirstMin = replied.length
    ? Math.round(replied.reduce((a, t) => a + (new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime()), 0) / replied.length / 60_000)
    : null;
  return {
    customer: c as unknown as Customer,
    tickets: tickets as unknown as { number: number; subject: string; status: string; priority: string; created_at: Date; updated_at: Date }[],
    avgFirstMin,
  };
}

export async function customerByEmail(ws: string, email: string) {
  const [c] = await sql()`select id, company from hd_customers where workspace_id = ${ws} and email = ${email.toLowerCase()}`;
  return (c ?? null) as { id: string; company: string } | null;
}

export async function otherTickets(ws: string, email: string, exceptNumber: number) {
  const rows = await sql()`select number, subject, status from hd_tickets
    where workspace_id = ${ws} and lower(customer_email) = ${email.toLowerCase()} and number <> ${exceptNumber}
    order by created_at desc limit 5`;
  return rows as unknown as { number: number; subject: string; status: string }[];
}

export async function updateCustomer(ws: string, id: string, input: { name: string; company: string; notes: string }) {
  if (!UUID.test(id)) return { error: "Customer not found." };
  const name = clean(input.name, 80);
  if (!name) return { error: "Please keep a name." };
  const [c] = await sql()`update hd_customers set name = ${name}, company = ${clean(input.company, 80)}, notes = ${clean(input.notes, 2000)}
    where id = ${id} and workspace_id = ${ws} returning id`;
  return c ? { ok: true as const } : { error: "Customer not found." };
}
