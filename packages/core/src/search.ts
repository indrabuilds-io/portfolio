import "server-only";
import { sql } from "./db.ts";
import { log } from "./log.ts";
import { likePattern, type SearchHit, type SearchRow, type SearchSource } from "./search-types.ts";

/** Runs each source for one workspace (one at a time: the local dev pool has one connection). */
export async function runSearch(app: string, workspaceId: string, sources: SearchSource[], q: unknown): Promise<SearchHit[]> {
  const pattern = likePattern(q);
  if (!pattern) return [];
  const hits: SearchHit[] = [];
  for (const s of sources) {
    try {
      const rows = (await sql().unsafe(s.sql, [workspaceId, pattern])) as unknown as SearchRow[];
      for (const r of rows) hits.push({ group: s.group, label: String(r.label ?? ""), sub: String(r.sub ?? ""), href: s.href(r) });
    } catch (e) {
      log("error", app, "search_failed", { group: s.group, error: String(e) });
    }
  }
  return hits;
}
