import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { auth } from "./auth.ts";
import { detectType } from "./filetype.ts";
import { ACCENT, KITS, canManageAccess, isKit, logoError } from "./g8-rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
const act = (ws: string, clientId: string, actor: string, text: string, fromClient = false) =>
  sql()`insert into cs_activity (workspace_id, client_id, actor, from_client, text) values (${ws}, ${clientId}, ${actor}, ${fromClient}, ${text})`;

// ---------- Permissions ----------

/** Who is looking: owners/admins (or no session, e.g. the portal) see every client. */
export async function viewer() {
  const s = await auth.getSession();
  return { all: !s || canManageAccess(s.role), userId: s?.userId ?? null };
}

/**
 * SQL condition on a clients row aliased `c`: hides restricted clients from people not given access.
 * Synchronous on purpose: a postgres.js fragment returned from an async function is awaited, which runs it as a query.
 */
export function visibleSql(v: { all: boolean; userId: string | null }) {
  if (v.all) return sql()`true`;
  return sql()`(not c.restricted or exists (select 1 from cs_access x where x.client_id = c.id and x.user_id = ${v.userId}))`;
}

export async function accessFor(ws: string, clientId: string) {
  const [c] = await sql()`select restricted, can_approve, access_set from cs_clients where id = ${clientId} and workspace_id = ${ws}`;
  const members = await sql()`select u.id, u.name, m.role, exists (select 1 from cs_access x where x.client_id = ${clientId} and x.user_id = u.id) as granted
    from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws}
    order by array_position(array['owner','admin','member','viewer'], m.role), u.name`;
  return {
    restricted: !!c?.restricted, canApprove: c?.can_approve !== false, accessSet: !!c?.access_set,
    members: members as unknown as { id: string; name: string; role: string; granted: boolean }[],
  };
}

export async function saveAccess(ws: string, actor: string, clientId: string, v: { restricted: boolean; canApprove: boolean; members: string[] }) {
  const s = await auth.requireEditor();
  if (!canManageAccess(s.role)) return { error: "Only owners and admins can change who sees a client." };
  if (!isUuid(clientId)) return { error: "Client not found." };
  const ids = v.members.filter(isUuid).slice(0, 200);
  const out = await sql().begin(async (tx) => {
    const [c] = await tx`update cs_clients set restricted = ${v.restricted}, can_approve = ${v.canApprove}, access_set = true
      where id = ${clientId} and workspace_id = ${ws} returning id`;
    if (!c) return { error: "Client not found." };
    await tx`delete from cs_access where client_id = ${clientId}`;
    if (v.restricted && ids.length) {
      await tx`insert into cs_access (client_id, user_id)
        select ${clientId}, m.user_id from core_members m where m.workspace_id = ${ws} and m.user_id = any(${ids}::uuid[])`;
    }
    await tx`insert into cs_activity (workspace_id, client_id, actor, text) values (${ws}, ${clientId}, ${actor},
      ${`set access: ${v.restricted ? "only chosen teammates" : "everyone in the team"}; client ${v.canApprove ? "can approve" : "can view only"}`})`;
    return { ok: true as const };
  });
  return out;
}

/** Who gets a notification about a client: everyone, or owners/admins plus the people given access. */
export async function audience(ws: string, clientId: string): Promise<"all" | string[]> {
  const [c] = await sql()`select restricted from cs_clients where id = ${clientId} and workspace_id = ${ws}`;
  if (!c?.restricted) return "all";
  const rows = await sql()`select m.user_id from core_members m where m.workspace_id = ${ws}
    and (m.role in ('owner','admin') or exists (select 1 from cs_access x where x.client_id = ${clientId} and x.user_id = m.user_id))`;
  return rows.map((r) => r.user_id as string);
}

// ---------- Projects ----------

export type Project = { id: string; name: string; status: "active" | "done"; milestones: number; milestones_done: number; open_items: number };

export async function listProjects(clientId: string) {
  return (await sql()`select p.id, p.name, p.status,
      (select count(*)::int from cs_milestones m where m.project_id = p.id) as milestones,
      (select count(*)::int from cs_milestones m where m.project_id = p.id and m.done_at is not null) as milestones_done,
      (select count(*)::int from cs_approvals a where a.project_id = p.id and a.status <> 'approved') as open_items
    from cs_projects p where p.client_id = ${clientId} order by (p.status = 'done'), p.created_at`) as unknown as Project[];
}

/** A project id from a form, only when it belongs to this client. */
export async function projectIn(clientId: string, projectId: string) {
  if (!isUuid(projectId) || !isUuid(clientId)) return null;
  const [p] = await sql()`select id from cs_projects where id = ${projectId} and client_id = ${clientId}`;
  return (p?.id as string | undefined) ?? null;
}

export async function createProject(ws: string, actor: string, clientId: string, name: string, kit: string) {
  const n = clean(name, 80);
  if (!n) return { error: "Name the project, e.g. “Website redesign”." };
  if (!isUuid(clientId)) return { error: "Client not found." };
  const k = isKit(kit) ? KITS[kit]! : KITS.blank!;
  return sql().begin(async (tx) => {
    const [c] = await tx`select id from cs_clients where id = ${clientId} and workspace_id = ${ws}`;
    if (!c) return { error: "Client not found." };
    const [{ count }] = await tx`select count(*)::int as count from cs_projects where client_id = ${clientId}`;
    if ((count as number) >= 30) return { error: "Up to 30 projects per client." };
    const [dup] = await tx`select 1 from cs_projects where client_id = ${clientId} and lower(name) = lower(${n})`;
    if (dup) return { error: "This client already has a project with that name." };
    const [p] = await tx`insert into cs_projects (workspace_id, client_id, name) values (${ws}, ${clientId}, ${n}) returning id`;
    let pos = Number((await tx`select coalesce(max(position), -1) + 1 as p from cs_milestones where client_id = ${clientId}`)[0]!.p);
    for (const m of k.milestones) await tx`insert into cs_milestones (workspace_id, client_id, project_id, title, position) values (${ws}, ${clientId}, ${p.id}, ${m}, ${pos++})`;
    for (const [t, note] of k.requests) await tx`insert into cs_requests (workspace_id, client_id, project_id, title, note) values (${ws}, ${clientId}, ${p.id}, ${t}, ${note})`;
    await tx`insert into cs_activity (workspace_id, client_id, actor, text) values (${ws}, ${clientId}, ${actor},
      ${`started the project ${n}${k.milestones.length ? ` (${k.name.toLowerCase()} kit)` : ""}`})`;
    return { ok: true as const, id: p.id as string };
  });
}

export async function setProjectStatus(ws: string, actor: string, id: string, status: string) {
  if (!isUuid(id) || !["active", "done"].includes(status)) return;
  const [p] = await sql()`update cs_projects set status = ${status} where id = ${id} and workspace_id = ${ws} returning client_id, name`;
  if (p) await act(ws, p.client_id as string, actor, `${status === "done" ? "finished" : "reopened"} the project ${p.name}`);
}

// ---------- Brand ----------

export type Brand = { agency_name: string; accent: string; logo_key: string | null; logo_mime: string | null };

export async function getBrand(ws: string) {
  const [b] = await sql()`select agency_name, accent, logo_key, logo_mime from cs_brand where workspace_id = ${ws}`;
  return (b ?? null) as Brand | null;
}

export async function saveBrand(ws: string, v: { name: string; accent: string; logo: { name: string; bytes: Uint8Array } | null; removeLogo: boolean }) {
  const s = await auth.requireEditor();
  if (!canManageAccess(s.role)) return { error: "Only owners and admins can change the agency brand." };
  const name = clean(v.name, 60);
  const accent = ACCENT.test(v.accent) ? v.accent.toLowerCase() : "#0f766e";
  const old = await getBrand(ws);
  let key = v.removeLogo ? null : old?.logo_key ?? null;
  let mime = v.removeLogo ? null : old?.logo_mime ?? null;
  if (v.logo) {
    const t = detectType(v.logo.name, v.logo.bytes);
    const err = logoError("error" in t ? null : t.mime, v.logo.bytes.byteLength);
    if (err) return { error: err };
    key = `${ws}/brand/${randomUUID()}`;
    mime = (t as { mime: string }).mime;
    await storage("clientspace").put(key, v.logo.bytes, mime);
  }
  await sql()`insert into cs_brand (workspace_id, agency_name, accent, logo_key, logo_mime, updated_at) values (${ws}, ${name}, ${accent}, ${key}, ${mime}, now())
    on conflict (workspace_id) do update set agency_name = excluded.agency_name, accent = excluded.accent, logo_key = excluded.logo_key,
      logo_mime = excluded.logo_mime, updated_at = now()`;
  if (old?.logo_key && old.logo_key !== key) await storage("clientspace").remove(old.logo_key).catch(() => {});
  return { ok: true as const };
}

export async function logoFor(ws: string) {
  const b = await getBrand(ws);
  if (!b?.logo_key || !b.logo_mime) return null;
  return { name: "logo", mime: b.logo_mime, storage_key: b.logo_key };
}

// ---------- Client onboarding ----------

export async function setupState(ws: string, clientId: string) {
  const [r] = await sql()`select
      (select count(*)::int from cs_projects where client_id = ${clientId}) as projects,
      (select count(*)::int from cs_milestones where client_id = ${clientId}) as milestones,
      (select count(*)::int from cs_requests where client_id = ${clientId}) as requests,
      c.access_set as "accessSet", (c.shared_at is not null) as "linkShared", (c.welcomed_at is not null) as welcomed
    from cs_clients c where c.id = ${clientId} and c.workspace_id = ${ws}`;
  return r as unknown as { projects: number; milestones: number; requests: number; accessSet: boolean; linkShared: boolean; welcomed: boolean } | undefined;
}

export async function markShared(ws: string, actor: string, clientId: string) {
  if (!isUuid(clientId)) return;
  const [c] = await sql()`update cs_clients set shared_at = coalesce(shared_at, now()) where id = ${clientId} and workspace_id = ${ws} returning id`;
  if (c) await act(ws, clientId, actor, "copied the welcome note with the portal link");
}

/** The client's first "Got it" on the portal welcome card. */
export async function markWelcomed(clientId: string, workspaceId: string, contact: string) {
  const [c] = await sql()`update cs_clients set welcomed_at = now() where id = ${clientId} and welcomed_at is null returning id`;
  if (c) await act(workspaceId, clientId, contact, "opened the portal for the first time", true);
}
