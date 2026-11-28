import "server-only";
import { sql } from "@p10/core/db.ts";

/** U5 dashboard data (UI/UX plan part 6, FormForge): waiting approvals, latest answers, 14-day trend. */
export async function overview(ws: string, me: string) {
  const waiting = await sql()`select s.number, s.created_at, s.form_id, f.title, (s.assignee_id = ${me}) as mine
    from ff_submissions s join ff_forms f on f.id = s.form_id
    where s.workspace_id = ${ws} and s.status = 'in_review' order by (s.assignee_id = ${me}) desc, s.created_at limit 4`;
  const [{ waitingTotal }] = await sql()`select count(*)::int as "waitingTotal" from ff_submissions where workspace_id = ${ws} and status = 'in_review'`;
  const latest = await sql()`select s.number, s.created_at, s.status, s.form_id, f.title
    from ff_submissions s join ff_forms f on f.id = s.form_id where s.workspace_id = ${ws} order by s.created_at desc limit 5`;
  const days = await sql()`select to_char(d, 'YYYY-MM-DD') as day,
      (select count(*)::int from ff_submissions s where s.workspace_id = ${ws} and s.created_at >= d and s.created_at < d + interval '1 day') as n
    from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d order by d`;
  return {
    waiting: waiting as unknown as { number: number; created_at: Date; form_id: string; title: string; mine: boolean }[],
    waitingTotal: waitingTotal as number,
    latest: latest as unknown as { number: number; created_at: Date; status: string; form_id: string; title: string }[],
    trend: days.map((d) => ({ day: d.day as string, n: d.n as number })),
  };
}
