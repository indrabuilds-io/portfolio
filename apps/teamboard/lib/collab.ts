import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { isUuid } from "./board.ts";
import { BUILT_IN_TEMPLATES, findMentions, toTemplate, type Template } from "./collab-rules.ts";
import { MAX_FILES, detectType, safeName } from "./filetype.ts";
import { mutedUsers } from "@p10/core/notify.ts";

/** Notifications, attachments and templates. Every query is scoped to the workspace. */
type U = { id: string; name: string };

// ---------- Notifications ----------

export async function notify(ws: string, users: string[], n: { taskId: string; projectId: string; kind: "mention" | "assigned"; body: string }) {
  const muted = await mutedUsers(sql(), "teamboard", [...new Set(users)], n.kind); // Preferences → "Notify me about"
  for (const u of new Set(users)) {
    if (muted.has(u)) continue;
    await sql()`insert into tb_notifications (workspace_id, user_id, task_id, project_id, kind, body)
      values (${ws}, ${u}, ${n.taskId}, ${n.projectId}, ${n.kind}, ${n.body.slice(0, 300)})`;
  }
}

/** After a comment is saved: tell everyone @mentioned (not the author). */
export async function notifyMentions(ws: string, author: U, taskId: string, body: string) {
  const people = (await sql()`select u.id, u.name from core_members m join core_users u on u.id = m.user_id
    where m.workspace_id = ${ws}`) as unknown as U[];
  const ids = findMentions(body, people).filter((id) => id !== author.id);
  if (!ids.length) return [];
  const [t] = await sql()`select title, project_id from tb_tasks where id = ${taskId} and workspace_id = ${ws}`;
  if (!t) return [];
  const excerpt = body.length > 120 ? `${body.slice(0, 117)}…` : body;
  await notify(ws, ids, { taskId, projectId: t.project_id as string, kind: "mention", body: `${author.name} mentioned you on “${t.title}”: ${excerpt}` });
  return ids;
}

export async function unreadCount(ws: string, user: string) {
  const [r] = await sql()`select count(*)::int as n from tb_notifications where workspace_id = ${ws} and user_id = ${user} and read_at is null`;
  return (r?.n as number) ?? 0;
}

export async function listNotifications(ws: string, user: string) {
  const rows = await sql()`select id, task_id, project_id, kind, body, created_at, read_at from tb_notifications
    where workspace_id = ${ws} and user_id = ${user} order by created_at desc limit 100`;
  return rows as unknown as { id: number; task_id: string | null; project_id: string | null; kind: "mention" | "assigned"; body: string; created_at: Date; read_at: Date | null }[];
}

/** Marks one (returns where to go) or all as read. */
export async function markRead(ws: string, user: string, id?: number) {
  if (id === undefined) {
    await sql()`update tb_notifications set read_at = now() where workspace_id = ${ws} and user_id = ${user} and read_at is null`;
    return null;
  }
  if (!Number.isSafeInteger(id)) return null;
  const [r] = await sql()`update tb_notifications set read_at = coalesce(read_at, now())
    where id = ${id} and workspace_id = ${ws} and user_id = ${user} returning task_id, project_id`;
  return r && r.project_id ? (r.task_id ? `/app/p/${r.project_id}?task=${r.task_id}` : `/app/p/${r.project_id}`) : null;
}

// ---------- Attachments ----------

export type Attachment = { id: string; name: string; mime: string; size_bytes: number; uploaded_by: string; created_at: Date };

export async function listAttachments(ws: string, taskId: string) {
  if (!isUuid(taskId)) return [];
  const rows = await sql()`select id, name, mime, size_bytes, uploaded_by, created_at from tb_attachments
    where task_id = ${taskId} and workspace_id = ${ws} order by created_at`;
  return rows as unknown as Attachment[];
}

/** Checks every file (real type from its bytes, size) before storing any. */
export async function addAttachments(ws: string, user: U, taskId: string, uploads: { name: string; bytes: Uint8Array }[]) {
  if (!isUuid(taskId)) return { error: "Task not found." };
  const [t] = await sql()`select id, title, project_id from tb_tasks where id = ${taskId} and workspace_id = ${ws}`;
  if (!t) return { error: "Task not found." };
  if (!uploads.length) return { error: "Choose a file first." };
  const [c] = await sql()`select count(*)::int as n from tb_attachments where task_id = ${taskId}`;
  if ((c!.n as number) + uploads.length > MAX_FILES * 2) return { error: `A task can hold up to ${MAX_FILES * 2} files.` };
  if (uploads.length > MAX_FILES) return { error: `Attach up to ${MAX_FILES} files at once.` };
  const checked = [];
  for (const u of uploads) {
    const name = safeName(u.name);
    const type = detectType(name, u.bytes);
    if ("error" in type) return { error: `${name}: ${type.error}` };
    checked.push({ name, mime: type.mime, bytes: u.bytes });
  }
  const store = storage("teamboard");
  for (const f of checked) {
    const key = `${ws}/${randomUUID()}`;
    await store.put(key, f.bytes, f.mime);
    await sql()`insert into tb_attachments (workspace_id, task_id, name, mime, size_bytes, storage_key, uploaded_by)
      values (${ws}, ${taskId}, ${f.name}, ${f.mime}, ${f.bytes.byteLength}, ${key}, ${user.name})`;
  }
  await sql()`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
    values (${ws}, ${t.project_id}, ${taskId}, ${user.name}, ${`attached ${checked.length === 1 ? checked[0]!.name : `${checked.length} files`} to “${t.title}”`})`;
  return { ok: true as const };
}

export async function deleteAttachment(ws: string, id: string) {
  if (!isUuid(id)) return;
  const [a] = await sql()`delete from tb_attachments where id = ${id} and workspace_id = ${ws} returning storage_key`;
  if (a) await storage("teamboard").remove(a.storage_key as string).catch(() => {});
}

export async function attachmentFile(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [a] = await sql()`select name, mime, storage_key from tb_attachments where id = ${id} and workspace_id = ${ws}`;
  return (a ?? null) as { name: string; mime: string; storage_key: string } | null;
}

/** Sends a stored file. Images, PDFs and text may show inline; the sandbox stops anything from running. */
export async function serveAttachment(f: { name: string; mime: string; storage_key: string }, wantInline: boolean) {
  const bytes = await storage("teamboard").get(f.storage_key);
  if (!bytes) return new Response("File missing", { status: 404 });
  const inline = wantInline && (f.mime === "application/pdf" || f.mime.startsWith("image/") || f.mime === "text/plain");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": f.mime === "text/plain" ? "text/plain; charset=utf-8" : f.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.name.replace(/[^\w.\- ()]/g, "_")}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      ...(inline && f.mime === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}

export async function cleanupDemoFiles(workspaceIds: string[]) {
  const rows = await sql()`select storage_key from tb_attachments where workspace_id = any(${workspaceIds}::uuid[])`;
  for (const r of rows) await storage("teamboard").remove(r.storage_key as string).catch(() => {});
}

// ---------- Templates ----------

export async function listTemplates(ws: string) {
  const saved = await sql()`select id, name, data from tb_templates where workspace_id = ${ws} order by created_at desc limit 50`;
  return [
    ...Object.entries(BUILT_IN_TEMPLATES).map(([key, t]) => ({ key, name: t.name, description: t.description, tasks: t.tasks.length, mine: false })),
    ...saved.map((r) => ({ key: `saved:${r.id}`, name: r.name as string, description: (r.data as Template).description, tasks: (r.data as Template).tasks.length, mine: true })),
  ];
}

export async function templateByKey(ws: string, key: string): Promise<Template | null> {
  if (key in BUILT_IN_TEMPLATES) return BUILT_IN_TEMPLATES[key]!;
  const id = key.startsWith("saved:") ? key.slice(6) : "";
  if (!isUuid(id)) return null;
  const [r] = await sql()`select data from tb_templates where id = ${id} and workspace_id = ${ws}`;
  return (r?.data as Template | undefined) ?? null;
}

export async function saveAsTemplate(ws: string, projectId: string, name: string) {
  if (!isUuid(projectId)) return { error: "Project not found." };
  const [p] = await sql()`select name, description, color from tb_projects where id = ${projectId} and workspace_id = ${ws}`;
  if (!p) return { error: "Project not found." };
  const columns = await sql()`select id, name, is_done from tb_columns where project_id = ${projectId} order by position`;
  const tasks = await sql()`select t.title, t.column_id, to_char(t.due_date, 'YYYY-MM-DD') as due_date, t.priority, t.labels,
      coalesce((select array_agg(c.text order by c.position) from tb_checks c where c.task_id = t.id), '{}') as checks
    from tb_tasks t join tb_columns c on c.id = t.column_id where t.project_id = ${projectId} order by c.position, t.position`;
  const today = new Date().toISOString().slice(0, 10);
  const tpl = toTemplate(p as never, columns as never, tasks as never, today);
  tpl.name = name.replace(/\u0000/g, "").trim().slice(0, 80) || `${p.name} template`;
  await sql()`insert into tb_templates (workspace_id, name, data) values (${ws}, ${tpl.name}, ${sql().json(tpl as never)})`;
  return { ok: true as const, name: tpl.name };
}
