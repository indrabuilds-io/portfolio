import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { detectType, safeName } from "./filetype.ts";
import type { ApprovalStatus } from "./schema.ts";
import { newToken } from "./seed.ts";
import { notify } from "@p10/core/notify.ts";
import { audience, viewer, visibleSql } from "./g8.ts";

/**
 * Two kinds of access:
 *  - the agency team: signed in, every query scoped to their workspace;
 *  - the client: no account, only a secret portal link that opens their own client space.
 * Rule: inside sql().begin(tx => …) only `tx` is used.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);

export type Client = {
  id: string; workspace_id: string; name: string; contact_name: string; contact_email: string; color: string;
  portal_token: string; created_at: Date; portal_expires_at: Date | null; portal_expiry_days: number | null;
  restricted?: boolean; can_approve?: boolean; welcomed_at?: Date | null; shared_at?: Date | null;
};
export type FileRow = { id: string; name: string; mime: string; size_bytes: number; from_client: boolean; uploader_name: string; created_at: Date };
export type Approval = {
  id: string; client_id: string; title: string; description: string; status: ApprovalStatus; due_date: string | null;
  version: number; decided_by: string | null; decided_at: Date | null; created_at: Date;
  file_id: string | null; file_name: string | null; file_mime: string | null; comments: number;
  client_name?: string; client_color?: string;
};
export type Comment = { id: number; from_client: boolean; author_name: string; body: string; created_at: Date };

// ---------- Agency side ----------

export async function listClients(ws: string) {
  const rows = await sql()`
    select c.*,
      (select count(*)::int from cs_approvals a where a.client_id = c.id and a.status = 'pending') as pending,
      (select count(*)::int from cs_approvals a where a.client_id = c.id and a.status = 'changes') as changes,
      (select count(*)::int from cs_files f where f.client_id = c.id) as files,
      (select max(created_at) from cs_activity x where x.client_id = c.id) as last_activity
    from cs_clients c where c.workspace_id = ${ws} and ${visibleSql(await viewer())} order by last_activity desc nulls last`;
  return rows as unknown as (Client & { pending: number; changes: number; files: number; last_activity: Date | null })[];
}

export async function getClient(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [c] = await sql()`select * from cs_clients c where c.id = ${id} and c.workspace_id = ${ws} and ${visibleSql(await viewer())}`;
  return (c ?? null) as Client | null;
}

export async function createClient(ws: string, actor: string, input: { name: string; contact: string; email: string; color: string }) {
  const name = clean(input.name, 80);
  const contact = clean(input.contact, 80);
  const email = clean(input.email, 160).toLowerCase();
  if (!name) return { error: "Please add the client's company name." };
  if (!contact) return { error: "Please add a contact person." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." };
  const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "#0f766e";
  const [c] = await sql()`insert into cs_clients (workspace_id, name, contact_name, contact_email, color, portal_token)
    values (${ws}, ${name}, ${contact}, ${email}, ${color}, ${newToken()}) returning id`;
  await logActivity(ws, c.id as string, actor, false, "created the client space");
  return { id: c.id as string };
}

export async function regenerateLink(ws: string, actor: string, id: string) {
  const c = await getClient(ws, id);
  if (!c) return;
  // A new link starts with the same expiry length the old one had (or none).
  await sql()`update cs_clients set portal_token = ${newToken()},
      portal_expires_at = case when portal_expiry_days is null then null else now() + make_interval(days => portal_expiry_days) end
    where id = ${id} and workspace_id = ${ws}`;
  await logActivity(ws, id, actor, false, "made a new portal link (the old link stopped working)");
}

async function logActivity(ws: string, clientId: string, actor: string, fromClient: boolean, text: string) {
  await sql()`insert into cs_activity (workspace_id, client_id, actor, from_client, text)
    values (${ws}, ${clientId}, ${actor}, ${fromClient}, ${text.slice(0, 300)})`;
}

export async function clientFiles(clientId: string) {
  const rows = await sql()`select id, name, mime, size_bytes, from_client, uploader_name, created_at, project_id
    from cs_files where client_id = ${clientId} order by created_at desc`;
  return rows as unknown as FileRow[];
}

export async function clientApprovals(clientId: string) {
  const rows = await sql()`select a.*, f.name as file_name, f.mime as file_mime,
      (select count(*)::int from cs_comments x where x.approval_id = a.id) as comments,
      to_char(a.due_date, 'YYYY-MM-DD') as due_date
    from cs_approvals a left join cs_files f on f.id = a.file_id
    where a.client_id = ${clientId}
    order by (a.status = 'pending') desc, (a.status = 'changes') desc, a.created_at desc`;
  return rows as unknown as Approval[];
}

export async function clientActivity(clientId: string, limit = 30) {
  const rows = await sql()`select actor, from_client, text, created_at from cs_activity
    where client_id = ${clientId} order by created_at desc, id desc limit ${limit}`;
  return rows as unknown as { actor: string; from_client: boolean; text: string; created_at: Date }[];
}

export async function openQueue(ws: string) {
  const rows = await sql()`select a.*, f.name as file_name, f.mime as file_mime, c.name as client_name, c.color as client_color,
      (select count(*)::int from cs_comments x where x.approval_id = a.id) as comments,
      to_char(a.due_date, 'YYYY-MM-DD') as due_date
    from cs_approvals a join cs_clients c on c.id = a.client_id left join cs_files f on f.id = a.file_id
    where a.workspace_id = ${ws} and a.status in ('pending','changes') and ${visibleSql(await viewer())}
    order by (a.status = 'changes') desc, a.due_date nulls last, a.created_at`;
  return rows as unknown as Approval[];
}

export async function getApproval(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [a] = await sql()`select a.*, f.name as file_name, f.mime as file_mime, to_char(a.due_date, 'YYYY-MM-DD') as due_date, 0 as comments
    from cs_approvals a join cs_clients c on c.id = a.client_id left join cs_files f on f.id = a.file_id
    where a.id = ${id} and a.workspace_id = ${ws} and ${visibleSql(await viewer())}`;
  if (!a) return null;
  const comments = await sql()`select id, from_client, author_name, body, created_at from cs_comments where approval_id = ${id} order by created_at, id`;
  return { approval: a as unknown as Approval, comments: comments as unknown as Comment[] };
}

/** Saves an uploaded file into a client space. Used by both the agency and the client portal. */
export async function saveFile(ws: string, clientId: string, file: { name: string; bytes: Uint8Array }, who: { name: string; fromClient: boolean }, projectId: string | null = null) {
  const name = safeName(file.name);
  const t = detectType(name, file.bytes);
  if ("error" in t) return { error: t.error };
  const key = `${ws}/${clientId}/${randomUUID()}`;
  await storage("clientspace").put(key, file.bytes, t.mime);
  const [f] = await sql()`insert into cs_files (workspace_id, client_id, name, mime, size_bytes, storage_key, from_client, uploader_name, project_id)
    values (${ws}, ${clientId}, ${name}, ${t.mime}, ${file.bytes.byteLength}, ${key}, ${who.fromClient}, ${who.name}, ${projectId}) returning id`;
  await logActivity(ws, clientId, who.name, who.fromClient, `uploaded ${name}`);
  return { id: f.id as string };
}

export async function deleteFile(ws: string, actor: string, fileId: string) {
  if (!isUuid(fileId)) return;
  const [f] = await sql()`delete from cs_files where id = ${fileId} and workspace_id = ${ws} returning storage_key, client_id, name`;
  if (!f) return;
  if (!(f.storage_key as string).startsWith("seed/")) await storage("clientspace").remove(f.storage_key as string).catch(() => {});
  await logActivity(ws, f.client_id as string, actor, false, `deleted ${f.name}`);
}

export async function fileForAgency(ws: string, fileId: string) {
  if (!isUuid(fileId)) return null;
  const [f] = await sql()`select f.id, f.name, f.mime, f.storage_key from cs_files f join cs_clients c on c.id = f.client_id
    where f.id = ${fileId} and f.workspace_id = ${ws} and ${visibleSql(await viewer())}`;
  return (f ?? null) as { id: string; name: string; mime: string; storage_key: string } | null;
}

export async function createApproval(
  ws: string,
  actor: string,
  clientId: string,
  input: { title: string; description: string; fileId: string | null; due: string },
  projectId: string | null = null,
) {
  const title = clean(input.title, 140);
  if (!title) return { error: "Please give the approval a title." };
  if (input.fileId) {
    const [f] = await sql()`select 1 from cs_files where id = ${input.fileId} and client_id = ${clientId}`;
    if (!f) return { error: "That file is not in this client space." };
  }
  const due = /^\d{4}-\d{2}-\d{2}$/.test(input.due) ? input.due : null;
  const [a] = await sql()`insert into cs_approvals (workspace_id, client_id, title, description, file_id, due_date, project_id)
    values (${ws}, ${clientId}, ${title}, ${clean(input.description, 2000)}, ${input.fileId}, ${due}, ${projectId}) returning id`;
  await logActivity(ws, clientId, actor, false, `asked for approval: ${title}`);
  return { id: a.id as string };
}

/** Agency sends a new version after "changes requested": attach the new file and ask again. */
export async function newVersion(ws: string, actor: string, approvalId: string, fileId: string | null, note: string) {
  const found = await getApproval(ws, approvalId);
  if (!found) return { error: "Approval not found." };
  const a = found.approval;
  await sql().begin(async (tx) => {
    await tx`update cs_approvals set status = 'pending', version = version + 1, decided_by = null, decided_at = null,
      file_id = coalesce(${fileId}, file_id) where id = ${a.id}`;
    if (note.trim()) {
      await tx`insert into cs_comments (approval_id, workspace_id, from_client, author_name, body)
        values (${a.id}, ${ws}, false, ${actor}, ${clean(note, 4000)})`;
    }
    await tx`insert into cs_activity (workspace_id, client_id, actor, text)
      values (${ws}, ${a.client_id}, ${actor}, ${`sent version ${a.version + 1} of ${a.title}`})`;
  });
  return { ok: true as const };
}

export async function agencyComment(ws: string, actor: string, approvalId: string, body: string) {
  const b = clean(body, 4000);
  if (!b) return { error: "Write a comment first." };
  const found = await getApproval(ws, approvalId);
  if (!found) return { error: "Approval not found." };
  await sql()`insert into cs_comments (approval_id, workspace_id, from_client, author_name, body)
    values (${approvalId}, ${ws}, false, ${actor}, ${b})`;
  return { ok: true as const };
}

export async function dashboard(ws: string) {
  const vis = visibleSql(await viewer());
  const [k] = await sql()`select
      count(distinct c.id)::int as clients,
      count(a.id) filter (where a.status = 'pending')::int as pending,
      count(a.id) filter (where a.status = 'changes')::int as changes,
      count(a.id) filter (where a.status = 'approved' and a.decided_at > now() - interval '30 days')::int as approved_month
    from cs_clients c left join cs_approvals a on a.client_id = c.id where c.workspace_id = ${ws} and ${vis}`;
  return k as unknown as { clients: number; pending: number; changes: number; approved_month: number };
}

// ---------- Client portal (secret link) ----------

export async function portalByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [c] = await sql()`select c.*, w.name as agency_name from cs_clients c
    join core_workspaces w on w.id = c.workspace_id
    where c.portal_token = ${token} and (c.portal_expires_at is null or c.portal_expires_at > now())`;
  return (c ?? null) as (Client & { agency_name: string }) | null;
}

/** For the friendly "this link has expired" page: the agency name only, nothing from the space. */
export async function expiredPortal(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [c] = await sql()`select w.name as agency_name from cs_clients c join core_workspaces w on w.id = c.workspace_id
    where c.portal_token = ${token} and c.portal_expires_at <= now()`;
  return (c ?? null) as { agency_name: string } | null;
}

export async function portalComments(clientId: string, approvalIds: string[]) {
  if (!approvalIds.length) return [] as (Comment & { approval_id: string })[];
  const rows = await sql()`select id, approval_id, from_client, author_name, body, created_at from cs_comments
    where approval_id = any(${approvalIds}::uuid[]) and workspace_id = (select workspace_id from cs_clients where id = ${clientId})
    order by created_at, id`;
  return rows as unknown as (Comment & { approval_id: string })[];
}

export async function decide(token: string, input: { approvalId: string; decision: string; name: string; comment: string }) {
  const c = await portalByToken(token);
  if (!c) return { error: "This link is no longer valid." };
  if (!isUuid(input.approvalId)) return { error: "Approval not found." };
  const decision = input.decision === "approve" ? "approved" : input.decision === "changes" ? "changes" : null;
  if (!decision) return { error: "Choose approve or request changes." };
  const name = clean(input.name, 80) || c.contact_name;
  const comment = clean(input.comment, 4000);
  if (decision === "changes" && !comment) return { error: "Please tell us what to change." };
  if (c.can_approve === false) return { error: "This space is view only. Reply to your contact if something needs a change." };
  const out = await sql().begin(async (tx) => {
    const [a] = await tx`select id, title, status from cs_approvals where id = ${input.approvalId} and client_id = ${c.id} for update`;
    if (!a) return { error: "Approval not found." };
    if (a.status !== "pending") return { error: "This item was already answered." };
    await tx`update cs_approvals set status = ${decision}, decided_by = ${name}, decided_at = now() where id = ${a.id}`;
    if (comment) {
      await tx`insert into cs_comments (approval_id, workspace_id, from_client, author_name, body)
        values (${a.id}, ${c.workspace_id}, true, ${name}, ${comment})`;
    }
    await tx`insert into cs_activity (workspace_id, client_id, actor, from_client, text)
      values (${c.workspace_id}, ${c.id}, ${name}, true, ${`${decision === "approved" ? "approved" : "requested changes on"} ${a.title}`})`;
    return { ok: true as const, decision, title: a.title as string, id: a.id as string };
  });
  if ("ok" in out) await notify("clientspace", c.workspace_id, { to: await audience(c.workspace_id, c.id), kind: "client_decision", href: `/app/c/${c.id}/a/${out.id}`,
    body: `${name} (${c.name}) ${out.decision === "approved" ? "approved" : "asked for changes on"} “${out.title}”.` });
  return out;
}

export async function fileForPortal(token: string, fileId: string) {
  const c = await portalByToken(token);
  if (!c || !isUuid(fileId)) return null;
  const [f] = await sql()`select id, name, mime, storage_key from cs_files where id = ${fileId} and client_id = ${c.id}`;
  return (f ?? null) as { id: string; name: string; mime: string; storage_key: string } | null;
}
