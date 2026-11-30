import "server-only";
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { RETENTION_DAYS, checkWebhookUrl, isPrivateAddress, notificationEmail, retentionCutoff, sign, validEmailList, webhookBody } from "./delivery.ts";
import type { Answers, Field } from "./fields.ts";

/** Per-form delivery settings: signed webhooks, notification emails, and how long answers are kept. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Local webhook addresses (localhost) are allowed only in development, or when CI tests the production build with its
// own throwaway receiver (FF_TEST_LOCAL_WEBHOOKS=1, set only in .github/workflows/ci.yml — never on the live site).
const devLocal = () => process.env.NODE_ENV !== "production" || process.env.FF_TEST_LOCAL_WEBHOOKS === "1";
export const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

type FormLite = { id: string; workspace_id: string; title: string; fields: Field[]; webhook_url: string; webhook_secret: string; notify_emails: string[] };

export async function setWebhook(ws: string, formId: string, rawUrl: string) {
  if (!UUID.test(formId)) return { error: "Form not found." };
  if (!rawUrl.trim()) {
    await sql()`update ff_forms set webhook_url = '' where id = ${formId} and workspace_id = ${ws}`;
    return { ok: true as const, message: "Webhook turned off" };
  }
  const c = checkWebhookUrl(rawUrl, devLocal());
  if ("error" in c) return c;
  await sql()`update ff_forms set webhook_url = ${c.url}, webhook_secret = case when webhook_secret = '' then ${newSecret()} else webhook_secret end
    where id = ${formId} and workspace_id = ${ws}`;
  return { ok: true as const, message: "Webhook saved" };
}

export async function rotateSecret(ws: string, formId: string) {
  if (!UUID.test(formId)) return;
  await sql()`update ff_forms set webhook_secret = ${newSecret()} where id = ${formId} and workspace_id = ${ws}`;
}

export async function setNotify(ws: string, formId: string, raw: string) {
  const list = validEmailList(raw);
  if (!Array.isArray(list)) return list;
  if (!UUID.test(formId)) return { error: "Form not found." };
  await sql()`update ff_forms set notify_emails = ${list} where id = ${formId} and workspace_id = ${ws}`;
  return { ok: true as const, message: list.length ? "Notifications saved" : "Notifications turned off" };
}

export async function setRetention(ws: string, formId: string, days: number) {
  if (!(RETENTION_DAYS as readonly number[]).includes(days) || !UUID.test(formId)) return { error: "Choose how long to keep answers." };
  await sql()`update ff_forms set retention_days = ${days} where id = ${formId} and workspace_id = ${ws}`;
  return { ok: true as const, message: "Saved. Older answers are deleted automatically." };
}

/** The notification email waits in the outbox inside the same transaction as the answer. */
export async function queueNotification(tx: TransactionSql<Record<string, unknown>>, f: FormLite, s: { number: number; answers: Answers }) {
  const e = notificationEmail(f, s, f.fields, `/app/f/${f.id}?tab=answers`);
  await tx`insert into ff_outbox (workspace_id, form_id, to_list, subject, body) values (${f.workspace_id}, ${f.id}, ${f.notify_emails}, ${e.subject}, ${e.text})`;
}

/**
 * Posts one signed JSON request. Addresses that resolve to private networks are refused (they could reach
 * the server's own internals), redirects are not followed, and every try is recorded.
 */
export async function deliverWebhook(f: FormLite, s: { number: number; created_at: Date | string; answers: Answers } | null) {
  const body = s ? webhookBody(f, s, f.fields) : JSON.stringify({ event: "test", form: { id: f.id, title: f.title }, sent_at: new Date().toISOString() });
  const started = Date.now();
  let status: number | null = null;
  let error = "";
  try {
    const u = new URL(f.webhook_url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (!(local && devLocal())) {
      const addrs = await lookup(u.hostname, { all: true });
      if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("The address points to a private network.");
    }
    const ts = Math.floor(Date.now() / 1000);
    const res = await fetch(u, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "User-Agent": "FormForge-Webhook/1", "X-FormForge-Timestamp": String(ts), "X-FormForge-Signature": sign(f.webhook_secret, ts, body) },
      body,
    });
    status = res.status;
    if (!res.ok) error = `The receiver answered ${res.status}.`;
  } catch (e) {
    error = e instanceof Error && e.name === "TimeoutError" ? "No answer within 5 seconds." : e instanceof Error ? e.message.slice(0, 200) : "Could not connect.";
  }
  await sql()`insert into ff_deliveries (workspace_id, form_id, submission_number, url, status, ok, error, ms)
    values (${f.workspace_id}, ${f.id}, ${s?.number ?? null}, ${f.webhook_url}, ${status}, ${!error}, ${error}, ${Date.now() - started})`;
  return { ok: !error, status, error };
}

export async function deliveries(ws: string, formId: string) {
  const rows = await sql()`select id, submission_number, status, ok, error, ms, created_at from ff_deliveries
    where form_id = ${formId} and workspace_id = ${ws} order by created_at desc, id desc limit 8`;
  return rows as unknown as { id: number; submission_number: number | null; status: number | null; ok: boolean; error: string; ms: number; created_at: Date }[];
}

export async function outbox(ws: string, formId: string) {
  const rows = await sql()`select id, to_list, subject, created_at from ff_outbox where form_id = ${formId} and workspace_id = ${ws} and sent_at is null
    order by created_at desc limit 5`;
  const [{ n }] = await sql()`select count(*)::int as n from ff_outbox where form_id = ${formId} and workspace_id = ${ws} and sent_at is null`;
  return { waiting: n as number, latest: rows as unknown as { id: string; to_list: string[]; subject: string; created_at: Date }[] };
}

/** Deletes answers (and their files) older than each form's retention period. Runs when the team opens the app. */
export async function purgeExpired(ws: string) {
  const forms = await sql()`select id, retention_days from ff_forms where workspace_id = ${ws} and retention_days > 0`;
  const { storage } = await import("@p10/core/storage.ts");
  for (const f of forms) {
    const cutoff = retentionCutoff(f.retention_days as number, new Date())!;
    const keys = await sql()`select x.storage_key from ff_files x join ff_submissions s on s.id = x.submission_id
      where s.form_id = ${f.id} and s.created_at < ${cutoff}`;
    for (const k of keys) await storage("formforge").remove(String(k.storage_key)).catch(() => {});
    const gone = await sql()`delete from ff_submissions where form_id = ${f.id} and created_at < ${cutoff} returning id`;
    if (gone.length) await sql()`update ff_forms set purged = purged + ${gone.length} where id = ${f.id}`;
  }
}

export async function olderThan(ws: string, formId: string, days: number) {
  const cutoff = retentionCutoff(days, new Date());
  if (!cutoff) return 0;
  const [{ n }] = await sql()`select count(*)::int as n from ff_submissions where form_id = ${formId} and workspace_id = ${ws} and created_at < ${cutoff}`;
  return n as number;
}
