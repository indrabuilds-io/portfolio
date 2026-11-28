import "server-only";
import { sql } from "@p10/core/db.ts";
import { notify } from "@p10/core/notify.ts";

/** When the app opens: one notification per follow-up that is due (dedupe by reminder, so each is told once while unread). */
export async function notifyDueReminders(ws: string, today: string) {
  const due = await sql()`select r.id, r.text, r.job_id, j.title, j.company from oo_reminders r left join oo_jobs j on j.id = r.job_id
    where r.workspace_id = ${ws} and r.done_at is null and r.due_date <= ${today} order by r.due_date limit 20`;
  for (const r of due) {
    const [told] = await sql()`select 1 from core_notifications where workspace_id = ${ws} and dedupe = ${`rem:${r.id}`} limit 1`;
    if (told) continue;
    await notify("outreachos", ws, { to: "all", kind: "reminder_due", href: r.job_id ? `/app/jobs/${r.job_id}` : "/app/pipeline", dedupe: `rem:${r.id}`,
      body: `Follow-up due: ${r.text}${r.title ? ` (${r.title} at ${r.company})` : ""}.` });
  }
}
