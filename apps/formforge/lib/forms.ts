import "server-only";
import { sql } from "@p10/core/db.ts";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { storage } from "@p10/core/storage.ts";
import { checkAnswers, checkDesign, type Answers, type Field } from "./fields.ts";
import { detectUpload, formatBytes, safeName } from "./filetype.ts";
import { deliverWebhook, queueNotification } from "./settings.ts";
import type { FormStatus } from "./schema.ts";
import { newToken } from "./seed.ts";
import { BLANK, TEMPLATES } from "./templates.ts";
import { notify } from "@p10/core/notify.ts";
import { canAnswer } from "./g14.ts";
import { routeNew } from "./g14b.ts";
import { auth } from "./auth.ts";

/**
 * Team queries are scoped to the signed-in workspace; the public form only knows the form's secret link.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);

export type Form = {
  id: string; workspace_id: string; title: string; description: string; thank_you: string; status: FormStatus;
  token: string; fields: Field[]; views: number; created_at: Date; updated_at: Date;
  webhook_url: string; webhook_secret: string; notify_emails: string[]; retention_days: number; purged: number;
  /** G14a: who may answer; the password is kept only as a hash (never sent to a browser). */
  access: "public" | "password" | "members"; password_hash: string;
};

export async function listForms(ws: string) {
  const rows = await sql()`select f.id, f.title, f.status, f.views, f.updated_at, jsonb_array_length(f.fields)::int as questions,
      (select count(*)::int from ff_submissions s where s.form_id = f.id) as submissions,
      (select count(*)::int from ff_submissions s where s.form_id = f.id and s.created_at > now() - interval '7 days') as week,
      (select max(created_at) from ff_submissions s where s.form_id = f.id) as last_at
    from ff_forms f where f.workspace_id = ${ws}
    order by (f.status = 'published') desc, f.updated_at desc`;
  return rows as unknown as {
    id: string; title: string; status: FormStatus; views: number; updated_at: Date; questions: number; submissions: number; week: number; last_at: Date | null;
  }[];
}

export async function totals(ws: string) {
  const [k] = await sql()`select
      (select count(*)::int from ff_forms where workspace_id = ${ws} and status = 'published') as live,
      (select count(*)::int from ff_submissions where workspace_id = ${ws}) as submissions,
      (select count(*)::int from ff_submissions where workspace_id = ${ws} and created_at > now() - interval '7 days') as week,
      (select coalesce(sum(views), 0)::int from ff_forms where workspace_id = ${ws}) as views`;
  return k as unknown as { live: number; submissions: number; week: number; views: number };
}

export async function createForm(ws: string, templateKey: string) {
  const t = TEMPLATES.find((x) => x.key === templateKey) ?? BLANK;
  const [f] = await sql()`insert into ff_forms (workspace_id, title, description, thank_you, token, fields)
    values (${ws}, ${t.title}, ${t.description}, ${t.thankYou}, ${newToken()}, ${sql().json(t.fields as never)}) returning id`;
  return f.id as string;
}

/** A new draft form from a ready design (e.g. drafted from a description). The design is checked again here. */
export async function createFromDesign(ws: string, d: { title: string; description: string; fields: Field[] }) {
  const checked = checkDesign(d.fields);
  if ("error" in checked) return { error: checked.error };
  const [f] = await sql()`insert into ff_forms (workspace_id, title, description, token, fields)
    values (${ws}, ${clean(d.title, 120) || "Untitled form"}, ${clean(d.description, 1000)}, ${newToken()}, ${sql().json(checked.fields as never)}) returning id`;
  return { id: f.id as string };
}

export async function getForm(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [f] = await sql()`select *, (select count(*)::int from ff_submissions s where s.form_id = ff_forms.id) as submissions
    from ff_forms where id = ${id} and workspace_id = ${ws}`;
  return (f ?? null) as (Form & { submissions: number }) | null;
}

/**
 * Saves the builder. `version` is the updated_at the builder loaded: if the form changed since
 * (another tab, a teammate), nothing is overwritten and the person is asked to reload.
 */
export async function saveDesign(ws: string, id: string, input: { title: string; description: string; thankYou: string; fields: unknown; version: string }): Promise<{ error: string } | { ok: true; version: string }> {
  const title = clean(input.title, 120);
  if (!title) return { error: "Please give the form a title." };
  const d = checkDesign(input.fields);
  if ("error" in d) return { error: d.error };
  if (!isUuid(id)) return { error: "Form not found." };
  const [row] = await sql()`update ff_forms set title = ${title}, description = ${clean(input.description, 1000)},
      thank_you = ${clean(input.thankYou, 500) || "Thanks! Your answers were sent."}, fields = ${sql().json(d.fields as never)}, updated_at = now()
    where id = ${id} and workspace_id = ${ws} and date_trunc('milliseconds', updated_at) = ${input.version}::timestamptz
    returning updated_at`;
  if (!row) {
    const [exists] = await sql()`select 1 from ff_forms where id = ${id} and workspace_id = ${ws}`;
    return { error: exists ? "This form was changed somewhere else (another tab?). Reload to get the latest version." : "Form not found." };
  }
  return { ok: true as const, version: new Date(row.updated_at as Date).toISOString() };
}

export async function setStatus(ws: string, id: string, status: string) {
  if (!isUuid(id) || !["draft", "published", "closed"].includes(status)) return { error: "Unknown status." };
  if (status === "published") {
    const f = await getForm(ws, id);
    if (!f) return { error: "Form not found." };
    if (!f.fields.length) return { error: "Add at least one question before publishing." };
  }
  await sql()`update ff_forms set status = ${status}, updated_at = now() where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function regenerateLink(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`update ff_forms set token = ${newToken()} where id = ${id} and workspace_id = ${ws}`;
}

export async function duplicateForm(ws: string, id: string) {
  const f = await getForm(ws, id);
  if (!f) return null;
  const [n] = await sql()`insert into ff_forms (workspace_id, title, description, thank_you, token, fields)
    values (${ws}, ${`${f.title} (copy)`.slice(0, 120)}, ${f.description}, ${f.thank_you}, ${newToken()}, ${sql().json(f.fields as never)}) returning id`;
  return n.id as string;
}

export async function deleteForm(ws: string, id: string) {
  if (!isUuid(id)) return;
  await removeFiles(await sql()`select storage_key from ff_files where form_id = ${id} and workspace_id = ${ws}`);
  await sql()`delete from ff_forms where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Submissions & analytics ----------

export type Submission = { id: string; number: number; answers: Answers; created_at: Date; status: string; tags: string[]; assignee_name: string | null };

/** G14b: also filters by pipeline status and by tag. */
export async function submissions(ws: string, formId: string, q = "", filter: { status?: string; tag?: string } = {}) {
  const like = `%${q.trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const status = filter.status ?? "";
  const tag = (filter.tag ?? "").slice(0, 24);
  const rows = await sql()`select s.id, s.number, s.answers, s.created_at, s.status, s.tags, u.name as assignee_name
    from ff_submissions s left join core_users u on u.id = s.assignee_id
    where s.form_id = ${formId} and s.workspace_id = ${ws} and (${q.trim()} = '' or s.answers::text ilike ${like})
      and (${status} = '' or s.status = ${status}) and (${tag} = '' or ${tag} = any(s.tags))
    order by s.number desc limit 5000`;
  return rows as unknown as Submission[];
}

export async function deleteSubmission(ws: string, id: string) {
  if (!isUuid(id)) return;
  await removeFiles(await sql()`select storage_key from ff_files where submission_id = ${id} and workspace_id = ${ws}`);
  await sql()`delete from ff_submissions where id = ${id} and workspace_id = ${ws}`;
}

/** Deletes stored files (rows go with their submission or form). */
export async function removeFiles(rows: readonly { storage_key?: unknown }[]) {
  const store = storage("formforge");
  for (const r of rows) await store.remove(String(r.storage_key)).catch(() => {});
}

/** Files attached to answers, for the answers table: "<submissionId>:<fieldId>" → file. */
export async function filesFor(ws: string, formId: string) {
  const rows = await sql()`select id, submission_id, field_id, name, size_bytes from ff_files where form_id = ${formId} and workspace_id = ${ws}`;
  return new Map(rows.map((r) => [`${r.submission_id}:${r.field_id}`, { id: r.id as string, name: r.name as string, size: r.size_bytes as number }]));
}

export async function fileForTeam(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [f] = await sql()`select name, mime, storage_key from ff_files where id = ${id} and workspace_id = ${ws}`;
  return (f ?? null) as { name: string; mime: string; storage_key: string } | null;
}

export async function perDay(ws: string, formId: string) {
  const rows = await sql()`select to_char(d, 'YYYY-MM-DD') as day,
      (select count(*)::int from ff_submissions s where s.form_id = ${formId} and s.workspace_id = ${ws} and s.created_at::date = d::date) as n
    from generate_series(current_date - 13, current_date, interval '1 day') d order by d`;
  return rows as unknown as { day: string; n: number }[];
}

// ---------- Public form (secret link) ----------

export async function formByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [f] = await sql()`select f.*, w.name as workspace_name from ff_forms f join core_workspaces w on w.id = f.workspace_id
    where f.token = ${token}`;
  return (f ?? null) as (Form & { workspace_name: string }) | null;
}

export async function countView(id: string) {
  await sql()`update ff_forms set views = views + 1 where id = ${id}`;
}

/**
 * Checks the answers against the form as it is now, then saves with the next number (row locked).
 * Files are checked by their bytes, stored, and linked to the answer; then the webhook and the notification email follow.
 */
export async function submit(token: string, raw: Record<string, string[]>, uploads: Record<string, { name: string; bytes: Uint8Array }> = {}) {
  const f = await formByToken(token);
  if (!f) return { error: "This form link is no longer valid." };
  if (f.status !== "published") return { error: f.status === "closed" ? "This form is closed and no longer takes answers." : "This form is not published yet." };
  // A private form is checked again here, not only on the page (the answers could be sent without opening it).
  const gate = await canAnswer(f);
  if (!gate.ok) return { error: gate.need === "password" ? "This form needs its password. Please reload the page." : "Please sign in to answer this form." };
  const checked = checkAnswers(f.fields, raw);
  if ("errors" in checked) return { fieldErrors: checked.errors };
  // Members-only forms know who answered (used so nobody approves their own request).
  const submittedBy = f.access === "members" ? (await auth.getSession())?.userId ?? null : null;
  const answers = checked.answers;
  // Only files for questions the person actually saw (and answered) are kept.
  const files: { fieldId: string; name: string; mime: string; bytes: Uint8Array; key: string }[] = [];
  for (const fl of f.fields.filter((x) => x.type === "file" && answers[x.id] !== undefined)) {
    const up = uploads[fl.id];
    if (!up) return { fieldErrors: { [fl.id]: "Please choose the file again." } };
    const t = detectUpload(up.name, up.bytes);
    if ("error" in t) return { fieldErrors: { [fl.id]: t.error } };
    const name = safeName(up.name);
    files.push({ fieldId: fl.id, name, mime: t.mime, bytes: up.bytes, key: `${f.workspace_id}/${randomUUID()}` });
    answers[fl.id] = `${name} (${formatBytes(up.bytes.byteLength)})`;
  }
  const store = storage("formforge");
  for (const x of files) await store.put(x.key, x.bytes, x.mime);
  try {
    const saved = await sql().begin(async (tx) => {
      const [n] = await tx`update ff_forms set next_number = next_number + 1
        where id = ${f.id} and status = 'published' returning next_number - 1 as number`;
      if (!n) return null;
      const [row] = await tx`insert into ff_submissions (workspace_id, form_id, number, answers, submitted_by)
        values (${f.workspace_id}, ${f.id}, ${n.number}, ${tx.json(answers as never)}, ${submittedBy}) returning id, number, created_at`;
      await routeNew(tx, f.workspace_id, f.id, row!.id as string, answers); // G14b routing rules
      for (const x of files) {
        await tx`insert into ff_files (workspace_id, form_id, submission_id, field_id, name, mime, size_bytes, storage_key)
          values (${f.workspace_id}, ${f.id}, ${row!.id}, ${x.fieldId}, ${x.name}, ${x.mime}, ${x.bytes.byteLength}, ${x.key})`;
      }
      if (f.notify_emails.length) await queueNotification(tx, f, { number: row!.number as number, answers });
      return { number: row!.number as number, created_at: row!.created_at as Date };
    });
    if (!saved) {
      await removeFiles(files.map((x) => ({ storage_key: x.key })));
      return { error: "This form is closed and no longer takes answers." };
    }
    await notify("formforge", f.workspace_id, { to: "all", kind: "response", href: `/app/f/${f.id}?tab=answers`, dedupe: `form:${f.id}`,
      body: `New answers to “${f.title}” (latest #${saved.number}).` });
    // The webhook is sent after the person already sees "Sent!", so a slow receiver never makes them wait.
    if (f.webhook_url) after(() => deliverWebhook(f, { ...saved, answers }).catch(() => {}));
    return { ok: true as const, thankYou: f.thank_you };
  } catch (e) {
    await removeFiles(files.map((x) => ({ storage_key: x.key })));
    throw e;
  }
}
