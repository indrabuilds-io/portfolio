/**
 * Saved filters and bulk actions (G2f). Pure rules, unit tested.
 */
export const MAX_VIEWS_PER_LIST = 12;
export const MAX_BULK = 100;

/** A list's filters as a query string, cleaned: only plain key=value pairs, no paging/flash params, sorted for equality. */
export function cleanQuery(q: unknown, drop: string[] = ["moved", "saved", "made", "new", "add", "b"]): string {
  if (typeof q !== "string") return "";
  const p = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  const out = new URLSearchParams();
  for (const [k, v] of [...p.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (!/^[a-z][a-z0-9_]{0,30}$/i.test(k) || drop.includes(k) || v.length > 200 || !v) continue;
    out.append(k, v);
  }
  const s = out.toString();
  return s.length > 500 ? "" : s ? `?${s}` : "";
}

export const isListPath = (p: unknown): p is string => typeof p === "string" && /^\/app(\/[a-z0-9-]+)*$/.test(p);

export function cleanViewName(n: unknown): string | null {
  if (typeof n !== "string") return null;
  const t = n.replace(/\s+/g, " ").trim();
  return t.length >= 1 && t.length <= 40 ? t : null;
}

/** Ids from a bulk form: unique, well-formed, capped. `shape` checks one id (uuid by default). */
export function bulkIds(values: unknown[], shape: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === "string" && shape.test(v)))].slice(0, MAX_BULK);
}

/** "3 documents moved to the trash." / "1 of 3 tickets changed (2 could not be changed)." */
export function bulkMessage(done: number, total: number, noun: [string, string], what: string): string {
  const n = (x: number) => `${x} ${x === 1 ? noun[0] : noun[1]}`;
  return done === total ? `${n(done)} ${what}.` : `${done} of ${n(total)} ${what} (${total - done} could not be changed).`;
}

/** A page's searchParams object → its cleaned query string (for "is this view saved?"). */
export function queryOf(sp: Record<string, string | string[] | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.append(k, v);
  return cleanQuery(p.toString());
}
