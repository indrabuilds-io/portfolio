import "server-only";
import type { Session } from "./auth.ts";
import type { TransactionSql } from "postgres";
import { sql, type Sql } from "./db.ts";

/** The pool, or the transaction a caller is inside (pass it: see below). */
export type Db = Sql | TransactionSql<Record<string, unknown>>;
import { log } from "./log.ts";
import { NO_PREFS, cleanPrefs, safeHref, type NotificationKind, type Prefs } from "./prefs-rules.ts";

/**
 * Shared in-app notifications (G2e) for apps without their own, and per-person preferences for every app.
 * Inside a transaction pass `db` (the tx): the local dev database has one connection, and a query outside the
 * transaction would wait for it forever.
 */

/** Who of `users` has muted `kind` in this app. */
export async function mutedUsers(db: Db, app: string, users: string[], kind: string): Promise<Set<string>> {
  if (!users.length) return new Set();
  const rows = await (db as Sql)<{ user_id: string }[]>`select user_id from core_prefs where app = ${app} and user_id = any(${users}) and ${kind} = any(muted)`;
  return new Set(rows.map((r) => r.user_id));
}

/**
 * Sends one notification to workspace members: `to: "all"` (public events, e.g. a client approved) or a list of user ids.
 * `except` is the person who caused it. With `dedupe`, nothing is added while an unread one with the same key exists
 * (so 30 form answers make one notification, not 30). Never throws: a notification must not break the action.
 */
export async function notify(app: string, workspaceId: string, n: {
  to: "all" | string[]; kind: string; body: string; href?: string; except?: string | null; dedupe?: string; db?: Db;
}) {
  const db = (n.db ?? sql()) as Sql;
  try {
    let users = n.to === "all"
      ? (await db<{ user_id: string }[]>`select user_id from core_members where workspace_id = ${workspaceId}`).map((r) => r.user_id)
      : (await db<{ user_id: string }[]>`select user_id from core_members where workspace_id = ${workspaceId} and user_id = any(${n.to})`).map((r) => r.user_id);
    users = [...new Set(users)].filter((u) => u !== n.except);
    const muted = await mutedUsers(db, app, users, n.kind);
    for (const u of users) {
      if (muted.has(u)) continue;
      if (n.dedupe) {
        const [dup] = await db`select 1 from core_notifications where user_id = ${u} and workspace_id = ${workspaceId} and dedupe = ${n.dedupe} and read_at is null limit 1`;
        if (dup) continue;
      }
      await db`insert into core_notifications (app, workspace_id, user_id, kind, body, href, dedupe)
        values (${app}, ${workspaceId}, ${u}, ${n.kind}, ${n.body.slice(0, 300)}, ${safeHref(n.href)}, ${n.dedupe ?? null})`;
    }
  } catch (e) {
    log("error", app, "notify_failed", { kind: n.kind, error: String(e) });
  }
}

export async function unreadNotifications(s: Session) {
  const [r] = await sql()<{ n: number }[]>`select count(*)::int as n from core_notifications where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and read_at is null`;
  return r?.n ?? 0;
}

export type NotificationRow = { id: number; kind: string; body: string; href: string; created_at: Date; read_at: Date | null };
export async function listNotifications(s: Session) {
  return sql()<NotificationRow[]>`select id::int as id, kind, body, href, created_at, read_at from core_notifications
    where user_id = ${s.userId} and workspace_id = ${s.workspaceId} order by created_at desc limit 100`;
}

/** Marks one as read and returns where it points, or marks all (no id). Only the person's own. */
export async function readNotification(s: Session, id?: number): Promise<string | null> {
  if (id === undefined) {
    await sql()`update core_notifications set read_at = now() where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and read_at is null`;
    return null;
  }
  if (!Number.isSafeInteger(id)) return null;
  const [r] = await sql()<{ href: string }[]>`update core_notifications set read_at = coalesce(read_at, now())
    where id = ${id} and user_id = ${s.userId} and workspace_id = ${s.workspaceId} returning href`;
  return r ? safeHref(r.href) : null;
}

export async function getPrefs(app: string, userId: string): Promise<Prefs> {
  try {
    const [r] = await sql()<{ time_zone: string | null; muted: string[]; start_page: string | null }[]>`
      select time_zone, muted, start_page from core_prefs where user_id = ${userId} and app = ${app}`;
    return r ? { timeZone: r.time_zone, muted: r.muted, startPage: r.start_page } : NO_PREFS;
  } catch {
    return NO_PREFS;
  }
}

export async function savePrefs(app: string, s: Session, input: { timeZone?: unknown; muted?: unknown; startPage?: unknown }, kinds: NotificationKind[], pages: string[]) {
  const p = cleanPrefs(input, kinds, pages);
  await sql()`insert into core_prefs (user_id, app, time_zone, muted, start_page) values (${s.userId}, ${app}, ${p.timeZone}, ${p.muted}, ${p.startPage})
    on conflict (user_id, app) do update set time_zone = excluded.time_zone, muted = excluded.muted, start_page = excluded.start_page, updated_at = now()`;
  return p;
}
