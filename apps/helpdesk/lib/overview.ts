import "server-only";
import { sql } from "@p10/core/db.ts";

/** U5 dashboard data (UI/UX plan part 6, HelpDesk): team workload, next ticket to answer, speed this week. */
export async function overview(ws: string) {
  const workload = await sql()`select u.id, u.name,
      (select count(*)::int from hd_tickets t where t.workspace_id = ${ws} and t.assignee_id = u.id and t.status in ('open','pending')) as open
    from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws} and m.role <> 'viewer'
    order by open desc, u.name limit 5`;
  const [next] = await sql()`select number, subject, created_at from hd_tickets
    where workspace_id = ${ws} and status = 'open' and first_response_at is null
    order by (priority = 'urgent') desc, (priority = 'high') desc, created_at limit 1`;
  const [week] = await sql()`select
      count(*) filter (where status in ('solved','closed') and updated_at > now() - interval '7 days')::int as solved,
      round(avg(extract(epoch from (first_response_at - created_at)) / 3600) filter (where first_response_at > now() - interval '7 days'))::int as "firstHours",
      count(*) filter (where status = 'open' and first_response_at is null)::int as waiting
    from hd_tickets where workspace_id = ${ws}`;
  return {
    workload: workload as unknown as { id: string; name: string; open: number }[],
    next: (next ?? null) as { number: number; subject: string; created_at: Date } | null,
    week: week as unknown as { solved: number; firstHours: number | null; waiting: number },
  };
}
