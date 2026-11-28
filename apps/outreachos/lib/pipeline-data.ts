import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./data.ts";
import { STAGES, funnel, isStage, suggestedFollowUp, type Stage } from "./pipeline.ts";
import { applyLimitError } from "./g15.ts";

/** Stages with history, reminders and contacts. Every query is scoped to the workspace. */
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const today = () => new Date().toISOString().slice(0, 10);

export async function moveStage(ws: string, jobId: string, to: string, note: string) {
  if (!isUuid(jobId) || !isStage(to)) return { error: "Choose a stage." };
  if (to === "applied") {
    // G15: the personal daily limit (checked before the transaction: never query outside a running one).
    const [cur] = await sql()`select status from oo_jobs where id = ${jobId} and workspace_id = ${ws}`;
    if (cur && cur.status !== "applied") {
      const over = await applyLimitError(ws);
      if (over) return { error: over };
    }
  }
  return sql().begin(async (tx) => {
    const [j] = await tx`select id, company, status from oo_jobs where id = ${jobId} and workspace_id = ${ws} for update`;
    if (!j) return { error: "Job not found." };
    if (j.status === to) return { ok: true as const, reminder: null };
    await tx`update oo_jobs set status = ${to}, updated_at = now() where id = ${jobId}`;
    await tx`insert into oo_stage_history (workspace_id, job_id, from_stage, to_stage, note)
      values (${ws}, ${jobId}, ${j.status}, ${to}, ${clean(note, 500)})`;
    // Leaving the pipeline closes its open reminders, so nothing nags about a closed application.
    if (to === "rejected" || to === "withdrawn") {
      await tx`update oo_reminders set done_at = now() where job_id = ${jobId} and done_at is null`;
      return { ok: true as const, reminder: null };
    }
    const s = suggestedFollowUp(to, j.company as string, today());
    if (s) {
      await tx`insert into oo_reminders (workspace_id, job_id, text, due_date, auto) values (${ws}, ${jobId}, ${s.text}, ${s.due}, true)`;
    }
    return { ok: true as const, reminder: s };
  });
}

export type HistoryRow = { from_stage: Stage | null; to_stage: Stage; note: string; at: Date };
export async function jobHistory(ws: string, jobId: string) {
  if (!isUuid(jobId)) return [];
  const rows = await sql()`select from_stage, to_stage, note, at from oo_stage_history
    where job_id = ${jobId} and workspace_id = ${ws} order by at desc, id desc`;
  return rows as unknown as HistoryRow[];
}

export async function workspaceFunnel(ws: string) {
  const rows = await sql()`select job_id, to_stage from oo_stage_history where workspace_id = ${ws}`;
  return funnel(rows as unknown as { job_id: string; to_stage: Stage }[]);
}

/** Jobs grouped by stage for the pipeline board. */
export async function pipeline(ws: string) {
  const rows = await sql()`select j.id, j.title, j.company, j.status, j.updated_at,
      (select min(r.due_date) from oo_reminders r where r.job_id = j.id and r.done_at is null)::text as next_due,
      (select count(*)::int from oo_contacts c where c.job_id = j.id) as contacts
    from oo_jobs j where j.workspace_id = ${ws} order by j.updated_at desc`;
  const jobs = rows as unknown as { id: string; title: string; company: string; status: Stage; updated_at: Date; next_due: string | null; contacts: number }[];
  return Object.fromEntries(STAGES.map((s) => [s, jobs.filter((j) => j.status === s)])) as Record<Stage, typeof jobs>;
}

// ---------- Reminders ----------

export type Reminder = { id: string; job_id: string | null; title: string | null; company: string | null; text: string; due_date: string; done_at: Date | null; auto: boolean };

export async function listReminders(ws: string, opts: { jobId?: string; open?: boolean } = {}) {
  const job = opts.jobId && isUuid(opts.jobId) ? opts.jobId : null;
  const rows = await sql()`select r.id, r.job_id, j.title, j.company, r.text, r.due_date::text, r.done_at, r.auto
    from oo_reminders r left join oo_jobs j on j.id = r.job_id
    where r.workspace_id = ${ws} and (${job}::uuid is null or r.job_id = ${job})
      and (${!opts.open} or r.done_at is null)
    order by (r.done_at is not null), r.due_date, r.created_at limit 200`;
  return rows as unknown as Reminder[];
}

export async function dueReminderCount(ws: string) {
  const [r] = await sql()`select count(*)::int as n from oo_reminders where workspace_id = ${ws} and done_at is null and due_date <= ${today()}`;
  return (r?.n as number) ?? 0;
}

export async function addReminder(ws: string, input: { jobId: string; text: string; due: string }) {
  const text = clean(input.text, 300);
  if (!text) return { error: "Write what to do." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.due) || Number.isNaN(Date.parse(input.due))) return { error: "Pick a date." };
  const job = isUuid(input.jobId) ? input.jobId : null;
  if (job) {
    const [j] = await sql()`select 1 from oo_jobs where id = ${job} and workspace_id = ${ws}`;
    if (!j) return { error: "Job not found." };
  }
  await sql()`insert into oo_reminders (workspace_id, job_id, text, due_date) values (${ws}, ${job}, ${text}, ${input.due})`;
  return { ok: true as const };
}

export async function toggleReminder(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`update oo_reminders set done_at = case when done_at is null then now() else null end where id = ${id} and workspace_id = ${ws}`;
}

export async function deleteReminder(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_reminders where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Contacts ----------

export type Contact = { id: string; job_id: string | null; job_title: string | null; name: string; role: string; company: string; email: string; link: string; notes: string; created_at: Date };

export async function listContacts(ws: string, opts: { jobId?: string; q?: string } = {}) {
  const job = opts.jobId && isUuid(opts.jobId) ? opts.jobId : null;
  const q = (opts.q ?? "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await sql()`select c.*, j.title as job_title from oo_contacts c left join oo_jobs j on j.id = c.job_id
    where c.workspace_id = ${ws} and (${job}::uuid is null or c.job_id = ${job})
      and (${q} = '' or c.name ilike ${like} or c.company ilike ${like} or c.role ilike ${like} or c.email ilike ${like})
    order by c.created_at desc limit 300`;
  return rows as unknown as Contact[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function addContact(ws: string, input: { jobId: string; name: string; role: string; company: string; email: string; link: string; notes: string }) {
  const name = clean(input.name, 80);
  if (!name) return { error: "Add a name." };
  const email = clean(input.email, 160);
  if (email && !EMAIL.test(email)) return { error: "That email does not look right." };
  let link = clean(input.link, 300);
  if (link) {
    try { const u = new URL(link); if (!/^https?:$/.test(u.protocol)) throw 0; link = u.toString(); } catch { return { error: "The profile link must start with https://" }; }
  }
  let company = clean(input.company, 120);
  const job = isUuid(input.jobId) ? input.jobId : null;
  if (job) {
    const [j] = await sql()`select company from oo_jobs where id = ${job} and workspace_id = ${ws}`;
    if (!j) return { error: "Job not found." };
    company ||= j.company as string;
  }
  await sql()`insert into oo_contacts (workspace_id, job_id, name, role, company, email, link, notes)
    values (${ws}, ${job}, ${name}, ${clean(input.role, 80)}, ${company}, ${email}, ${link}, ${clean(input.notes, 1000)})`;
  return { ok: true as const };
}

export async function deleteContact(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_contacts where id = ${id} and workspace_id = ${ws}`;
}
