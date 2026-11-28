/**
 * Reads real facts out of the code (database tables, pages, API routes, test counts), so the portfolio
 * never states a number someone typed by hand. Pure functions, unit tested; used by scripts/portfolio-facts.mjs.
 */

export type Table = { name: string; columns: string[] };

const NOT_COLUMN = /^(primary|unique|constraint|foreign|check|exclude)\b/i;

/** Tables and their columns from migration SQL: "create table x (...)" plus later "alter table x add column y". */
export function parseTables(src: string): Table[] {
  const tables = new Map<string, string[]>();
  const create = /create table (?:if not exists )?(\w+)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = create.exec(src))) {
    // Walk to the matching closing bracket (columns can contain brackets, e.g. numeric(10,2) or check (...)).
    let depth = 1, i = create.lastIndex;
    while (i < src.length && depth) { if (src[i] === "(") depth++; else if (src[i] === ")") depth--; i++; }
    const body = src.slice(create.lastIndex, i - 1);
    const cols: string[] = [];
    let part = "", d = 0;
    for (const ch of body + ",") {
      if (ch === "(") d++;
      if (ch === ")") d--;
      if (ch === "," && d === 0) {
        const line = part.replace(/--.*$/gm, "").trim();
        const name = line.match(/^"?(\w+)"?\s/)?.[1];
        if (name && !NOT_COLUMN.test(line)) cols.push(name);
        part = "";
      } else part += ch;
    }
    tables.set(m[1]!, cols);
  }
  const alter = /alter table (\w+) add column (?:if not exists )?(\w+)/gi;
  while ((m = alter.exec(src))) tables.get(m[1]!)?.push(m[2]!);
  return [...tables].map(([name, columns]) => ({ name, columns }));
}

/** Browser test steps: `await step("…", …)`. */
export const countSteps = (e2e: string) => (e2e.match(/await step\(\s*["'`]/g) ?? []).length;

/** Unit tests: `it("…", …)`. */
export const countUnit = (srcs: string[]) => srcs.reduce((a, s) => a + (s.match(/(^|\s)it\(\s*["'`]/gm) ?? []).length, 0);

/** "app/(auth)/login/page.tsx" → "/login"; "app/app/f/[id]/page.tsx" → "/app/f/:id"; API routes likewise. */
export function routeOf(file: string) {
  const p = file.replace(/\\/g, "/").replace(/^app\//, "").replace(/\/?(page|route)\.tsx?$/, "")
    .split("/").filter((s) => s && !/^\(.*\)$/.test(s)).map((s) => s.replace(/^\[(\.\.\.)?(\w+)\]$/, ":$2")).join("/");
  return `/${p}`;
}

export type ActionInfo = { name: string; section: string; access: "editor" | "member" | "public" };

/**
 * Server actions from a "use server" file: name, the section comment above it ("// ---------- Tickets ----------")
 * and who may call it — read from the session check in its body, or in a local helper it calls (e.g. `me()`).
 */
export function parseActions(src: string): ActionInfo[] {
  // Top-level chunks: section comments and declarations that start at column 0.
  const parts = src.split(/(?=^(?:export )?(?:async function |function |const )\w+|^\/\/ -{3,} .+ -{3,}$)/m);
  const level = (body: string): "editor" | "member" | null => (/requireEditor\(\)/.test(body) ? "editor" : /requireSession\(\)|getSession\(\)/.test(body) ? "member" : null);
  const helpers = new Map<string, "editor" | "member">();
  for (const p of parts) {
    const m = p.match(/^(?:async function |function |const )(\w+)/);
    const l = m ? level(p) : null;
    if (m && l) helpers.set(m[1]!, l);
  }
  const out: ActionInfo[] = [];
  const bodies = new Map<string, string>();
  let section = "General";
  for (const p of parts) {
    const head = p.match(/^\/\/ -{3,} (.+?) -{3,}$/m);
    if (head && p.startsWith("//")) { section = head[1]!.trim(); continue; }
    const m = p.match(/^export async function (\w+)/);
    if (!m) continue;
    let access = level(p);
    if (!access) for (const [h, l] of helpers) if (new RegExp(`\\b${h}\\(`).test(p)) { access = l; if (l === "editor") break; }
    out.push({ name: m[1]!, section, access: access ?? "public" });
    bodies.set(m[1]!, p);
  }
  // An action that calls another, checked action (e.g. a form wrapper) gets that action's check.
  for (const a of out) if (a.access === "public") {
    const via = out.find((b) => b !== a && b.access !== "public" && new RegExp(`\\b${b.name}\\(`).test(bodies.get(a.name)!));
    if (via) a.access = via.access;
  }
  return out;
}
