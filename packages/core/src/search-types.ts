/**
 * Record search for the Ctrl+K command centre (G2). Each app lists its sources in lib/search.ts as plain SQL text:
 * $1 is the workspace id and $2 the escaped "%words%" pattern — the typed words never become part of the SQL.
 * Every query must return `id`, `label` and `sub` (text, may be empty) plus anything `href` needs, and end with a LIMIT.
 * packages/core/tests/app-search.test.ts runs every source against each app's real schema.
 */
export type SearchRow = { id: string; label: string; sub: string } & Record<string, unknown>;
export type SearchSource = { group: string; sql: string; href: (row: SearchRow) => string };
export type SearchHit = { group: string; label: string; sub: string; href: string };

/** "50%_off\" → "%50\%\_off\\%" for ILIKE. Returns null when there is nothing worth searching. */
export function likePattern(q: unknown): string | null {
  if (typeof q !== "string") return null;
  const t = q.trim().replace(/\s+/g, " ").slice(0, 80);
  if (t.length < 2) return null;
  return `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
