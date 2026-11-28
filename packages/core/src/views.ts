import "server-only";
import type { Session } from "./auth.ts";
import { sql } from "./db.ts";
import { track } from "./usage.ts";
import { MAX_VIEWS_PER_LIST, cleanQuery, cleanViewName, isListPath } from "./views-rules.ts";

export type SavedView = { id: number; name: string; query: string };

/** The signed-in person's saved filters for one list. */
export async function listViews(app: string, s: Session, path: string): Promise<SavedView[]> {
  if (!isListPath(path)) return [];
  return sql()<SavedView[]>`select id::int as id, name, query from core_saved_views
    where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and app = ${app} and path = ${path} order by created_at`;
}

export async function saveView(app: string, s: Session, input: { path: unknown; name: unknown; query: unknown }) {
  const name = cleanViewName(input.name);
  const query = cleanQuery(input.query);
  if (!isListPath(input.path)) return { error: "This list cannot be saved." };
  if (!name) return { error: "Give the view a name (up to 40 characters)." };
  if (!query) return { error: "Choose a filter or search first, then save it." };
  const [{ n }] = await sql()<{ n: number }[]>`select count(*)::int as n from core_saved_views
    where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and app = ${app} and path = ${input.path}`;
  const [dup] = await sql()`select 1 from core_saved_views where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and path = ${input.path} and name = ${name}`;
  if (!dup && n >= MAX_VIEWS_PER_LIST) return { error: `You can keep up to ${MAX_VIEWS_PER_LIST} saved views per list. Remove one first.` };
  await sql()`insert into core_saved_views (user_id, workspace_id, app, path, name, query) values (${s.userId}, ${s.workspaceId}, ${app}, ${input.path}, ${name}, ${query})
    on conflict (user_id, workspace_id, path, name) do update set query = excluded.query, created_at = now()`;
  await track(app, "filter_saved", input.path);
  return { ok: true as const, name };
}

export async function deleteView(s: Session, id: number) {
  if (!Number.isSafeInteger(id)) return;
  await sql()`delete from core_saved_views where id = ${id} and user_id = ${s.userId} and workspace_id = ${s.workspaceId}`;
}
