import "server-only";
import { sql } from "@p10/core/db.ts";

/** U5 dashboard data (UI/UX plan part 6, OutreachOS): follow-ups due, next interviews, applications in progress. */
export async function overview(ws: string, today: string) {
  const soon = new Date(Date.parse(today) + 3 * 86400_000).toISOString().slice(0, 10);
  const followUps = await sql()`select r.id, r.text, r.due_date::text as due, j.company from oo_reminders r left join oo_jobs j on j.id = r.job_id
    where r.workspace_id = ${ws} and r.done_at is null and r.due_date <= ${soon} order by r.due_date limit 3`;
  const [{ dueCount }] = await sql()`select count(*)::int as "dueCount" from oo_reminders where workspace_id = ${ws} and done_at is null and due_date <= ${today}`;
  const interviews = await sql()`select r.id, r.name, r.scheduled_on::text as on_day, j.company from oo_rounds r join oo_jobs j on j.id = r.job_id
    where r.workspace_id = ${ws} and r.outcome = 'pending' and r.scheduled_on >= ${today} order by r.scheduled_on limit 3`;
  const [{ active }] = await sql()`select count(*)::int as active from oo_jobs where workspace_id = ${ws} and status in ('applied','interview','offer')`;
  return {
    followUps: followUps as unknown as { id: string; text: string; due: string; company: string | null }[],
    dueCount: dueCount as number,
    interviews: interviews as unknown as { id: string; name: string; on_day: string; company: string }[],
    active: active as number,
  };
}
