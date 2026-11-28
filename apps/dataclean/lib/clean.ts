import type { Table } from "./csv.ts";

/**
 * The cleaning engine. Pure functions, no database: a dataset is the original table plus a list of
 * steps (a "recipe"). The cleaned table is always recipe(original), so every step can be undone.
 */

export type Step =
  | { op: "trim"; col: string | null }
  | { op: "drop_empty_rows" }
  | { op: "dedupe"; cols: string[] | null }
  | { op: "case"; col: string; mode: "lower" | "upper" | "title" }
  | { op: "date"; col: string; order: "dmy" | "mdy" | "ymd" }
  | { op: "number"; col: string; decimal: "dot" | "comma" }
  | { op: "excel_date"; col: string }
  | { op: "fill"; col: string; value: string }
  | { op: "replace"; col: string; find: string; replace: string }
  | { op: "drop_col"; col: string }
  | { op: "rename"; col: string; to: string }
  | { op: "rule"; col: string; rule: "required" | "email" | "number" | "date" | "unique" }
  | { op: "drop_invalid" }
  // G11: manual column mapping (output columns in order; from null = a new empty column) and row filters.
  | { op: "map"; cols: { from: string | null; to: string }[] }
  | { op: "filter"; col: string; test: FilterTest; value: string };

export type FilterTest = "contains" | "not_contains" | "equals" | "empty" | "not_empty";
export const FILTER_TESTS: Record<FilterTest, string> = {
  contains: "contains", not_contains: "does not contain", equals: "is exactly", empty: "is empty", not_empty: "is not empty",
};
/** One cell against a filter. Text tests ignore capitals and outer spaces. */
export function passes(v: string, test: FilterTest, value: string) {
  const a = v.trim().toLowerCase();
  const b = value.trim().toLowerCase();
  switch (test) {
    case "contains": return a.includes(b);
    case "not_contains": return !a.includes(b);
    case "equals": return a === b;
    case "empty": return a === "";
    case "not_empty": return a !== "";
  }
}

export type ColType = "number" | "date" | "email" | "boolean" | "text" | "empty";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
const BOOL = /^(true|false|yes|no|y|n|0|1)$/i;

export function describe(s: Step): string {
  switch (s.op) {
    case "trim": return s.col ? `Trim spaces in “${s.col}”` : "Trim spaces in every column";
    case "drop_empty_rows": return "Remove empty rows";
    case "dedupe": return s.cols ? `Remove duplicates by ${s.cols.map((c) => `“${c}”`).join(", ")}` : "Remove duplicate rows";
    case "case": return `${{ lower: "lowercase", upper: "UPPERCASE", title: "Title Case" }[s.mode]} “${s.col}”`;
    case "date": return `Dates in “${s.col}” → YYYY-MM-DD (read as ${s.order.toUpperCase()})`;
    case "number": return `Clean numbers in “${s.col}”`;
    case "excel_date": return `Excel date numbers in “${s.col}” → dates`;
    case "fill": return `Fill empty “${s.col}” with “${s.value}”`;
    case "replace": return `Replace “${s.find}” with “${s.replace}” in “${s.col}”`;
    case "drop_col": return `Remove column “${s.col}”`;
    case "rename": return `Rename “${s.col}” to “${s.to}”`;
    case "rule": return `Check “${s.col}” is ${{ required: "filled in", email: "a valid email", number: "a number", date: "a date", unique: "unique" }[s.rule]}`;
    case "drop_invalid": return "Remove rows that fail the checks";
    case "map": {
      const renamed = s.cols.filter((c) => c.from && c.from !== c.to).length;
      const added = s.cols.filter((c) => !c.from).length;
      return `Map columns: ${s.cols.length} kept in order${renamed ? `, ${renamed} renamed` : ""}${added ? `, ${added} added empty` : ""}`;
    }
    case "filter": return `Keep rows where “${s.col}” ${FILTER_TESTS[s.test]}${s.test === "empty" || s.test === "not_empty" ? "" : ` “${s.value}”`}`;
  }
}

// ---------- Value helpers ----------

export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-'’(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Parses messy numbers: "$1,200.50", "1 200", "(45)", "1.234,56" (comma decimals), "12%". */
export function parseNumber(v: string, decimal: "dot" | "comma" = "dot"): string | null {
  let s = v.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[\s $€£₹¥%]|USD|EUR|GBP|INR/gi, "");
  if (s.startsWith("-")) {
    neg = !neg;
    s = s.slice(1);
  }
  s = decimal === "comma" ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = String(Number(s));
  return neg && n !== "0" ? `-${n}` : n;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
function validYmd(y: number, m: number, d: number) {
  if (y < 100) y += y < 50 ? 2000 : 1900;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Turns "03/04/2025", "2025.4.3", "3 Apr 2025", "April 3, 2025" into ISO dates. `order` decides 03/04 (DMY vs MDY). */
export function parseDate(v: string, order: "dmy" | "mdy" | "ymd" = "dmy"): string | null {
  const s = v.trim().replace(/\s+/g, " ");
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s);
  if (m) return validYmd(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) {
    const [a, b, y] = [+m[1]!, +m[2]!, +m[3]!];
    if (a > 12 && b <= 12) return validYmd(y, b, a);
    if (b > 12 && a <= 12) return validYmd(y, a, b);
    return order === "mdy" ? validYmd(y, a, b) : validYmd(y, b, a);
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?,? (\d{4})$/i.exec(s);
  if (m) {
    const mi = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    return mi >= 0 ? validYmd(+m[3]!, mi + 1, +m[1]!) : null;
  }
  m = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(s);
  if (m) {
    const mi = MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase());
    return mi >= 0 ? validYmd(+m[3]!, mi + 1, +m[2]!) : null;
  }
  return null;
}

/** Excel stores dates as days since 1899-12-30. */
export function excelSerialToDate(v: string): string | null {
  const n = Number(v.trim());
  if (!Number.isFinite(n) || n < 1 || n > 80000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400_000);
  return d.toISOString().slice(0, 10);
}

export function typeOf(values: string[]): ColType {
  const filled = values.filter((v) => v.trim() !== "");
  if (!filled.length) return "empty";
  const share = (re: RegExp) => filled.filter((v) => re.test(v.trim())).length / filled.length;
  if (share(EMAIL) >= 0.6) return "email";
  if (share(ISO_DATE) >= 0.6 || filled.filter((v) => parseDate(v) !== null).length / filled.length >= 0.6) return "date";
  if (share(PLAIN_NUMBER) >= 0.6 || filled.filter((v) => parseNumber(v) !== null).length / filled.length >= 0.8) return "number";
  if (share(BOOL) >= 0.9 && new Set(filled.map((v) => v.toLowerCase())).size <= 4) return "boolean";
  return "text";
}

// ---------- Applying a recipe ----------

export type Result = {
  table: Table;
  rules: { col: string; rule: string }[];
  /** row index → column index → message, for cells that fail a check */
  invalid: Map<number, Map<number, string>>;
  log: { step: Step; changed: number; error?: string }[];
};

function checkRules(t: Table, rules: { col: string; rule: string }[]) {
  const invalid = new Map<number, Map<number, string>>();
  const mark = (r: number, c: number, msg: string) => {
    if (!invalid.has(r)) invalid.set(r, new Map());
    invalid.get(r)!.set(c, msg);
  };
  for (const { col, rule } of rules) {
    const c = t.headers.indexOf(col);
    if (c < 0) continue;
    const seen = new Map<string, number>();
    t.rows.forEach((row, r) => {
      const v = row[c]!.trim();
      if (rule === "required" && !v) mark(r, c, "Required");
      if (!v) return;
      if (rule === "email" && !EMAIL.test(v)) mark(r, c, "Not a valid email");
      if (rule === "number" && !PLAIN_NUMBER.test(v)) mark(r, c, "Not a number");
      if (rule === "date" && !ISO_DATE.test(v)) mark(r, c, "Not a YYYY-MM-DD date");
      if (rule === "unique") {
        const k = v.toLowerCase();
        if (seen.has(k)) {
          mark(r, c, "Duplicate value");
          mark(seen.get(k)!, c, "Duplicate value");
        } else seen.set(k, r);
      }
    });
  }
  return invalid;
}

function mapColumn(t: Table, col: string, fn: (v: string) => string): number {
  const c = t.headers.indexOf(col);
  if (c < 0) throw new Error(`Column “${col}” no longer exists`);
  let changed = 0;
  for (const row of t.rows) {
    const next = fn(row[c]!);
    if (next !== row[c]) {
      row[c] = next;
      changed++;
    }
  }
  return changed;
}

export function applyRecipe(original: Table, steps: Step[]): Result {
  const t: Table = { headers: [...original.headers], rows: original.rows.map((r) => [...r]) };
  const rules: { col: string; rule: string }[] = [];
  const log: Result["log"] = [];
  for (const step of steps) {
    try {
      let changed = 0;
      switch (step.op) {
        case "trim": {
          const cols = step.col ? [step.col] : t.headers;
          for (const col of cols) changed += mapColumn(t, col, (v) => v.replace(/\s+/g, " ").trim());
          break;
        }
        case "drop_empty_rows": {
          const before = t.rows.length;
          t.rows = t.rows.filter((r) => r.some((v) => v.trim() !== ""));
          changed = before - t.rows.length;
          break;
        }
        case "dedupe": {
          const idx = (step.cols ?? t.headers).map((c) => t.headers.indexOf(c)).filter((i) => i >= 0);
          const seen = new Set<string>();
          const before = t.rows.length;
          t.rows = t.rows.filter((r) => {
            const key = idx.map((i) => r[i]!.trim().toLowerCase()).join("\u0001");
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          changed = before - t.rows.length;
          break;
        }
        case "case":
          changed = mapColumn(t, step.col, (v) => (step.mode === "lower" ? v.toLowerCase() : step.mode === "upper" ? v.toUpperCase() : titleCase(v)));
          break;
        case "date":
          changed = mapColumn(t, step.col, (v) => (v.trim() ? parseDate(v, step.order) ?? v : v));
          break;
        case "number":
          changed = mapColumn(t, step.col, (v) => (v.trim() ? parseNumber(v, step.decimal) ?? v : v));
          break;
        case "excel_date":
          changed = mapColumn(t, step.col, (v) => (/^\d{4,5}(\.\d+)?$/.test(v.trim()) ? excelSerialToDate(v) ?? v : v));
          break;
        case "fill":
          changed = mapColumn(t, step.col, (v) => (v.trim() ? v : step.value));
          break;
        case "replace":
          if (!step.find) break;
          changed = mapColumn(t, step.col, (v) => v.split(step.find).join(step.replace));
          break;
        case "drop_col": {
          const c = t.headers.indexOf(step.col);
          if (c < 0) throw new Error(`Column “${step.col}” no longer exists`);
          t.headers.splice(c, 1);
          for (const r of t.rows) r.splice(c, 1);
          changed = 1;
          break;
        }
        case "rename": {
          const c = t.headers.indexOf(step.col);
          if (c < 0) throw new Error(`Column “${step.col}” no longer exists`);
          if (t.headers.includes(step.to)) throw new Error(`A column called “${step.to}” already exists`);
          t.headers[c] = step.to;
          for (const r of rules) if (r.col === step.col) r.col = step.to;
          changed = 1;
          break;
        }
        case "rule":
          rules.push({ col: step.col, rule: step.rule });
          break;
        case "drop_invalid": {
          const bad = checkRules(t, rules);
          const before = t.rows.length;
          t.rows = t.rows.filter((_, i) => !bad.has(i));
          changed = before - t.rows.length;
          break;
        }
        case "map": {
          const idx = step.cols.map((c) => (c.from === null ? -1 : t.headers.indexOf(c.from)));
          const lost = step.cols.find((c, i) => c.from !== null && idx[i]! < 0);
          if (lost) throw new Error(`Column “${lost.from}” no longer exists`);
          // A tag column (used by the preview) always travels along, first.
          const tag = t.headers.findIndex((h) => h.startsWith("\u0000"));
          const before = t.headers.join("\u0001");
          t.headers = [...(tag >= 0 ? [t.headers[tag]!] : []), ...step.cols.map((c) => c.to)];
          t.rows = t.rows.map((r) => [...(tag >= 0 ? [r[tag]!] : []), ...idx.map((i) => (i < 0 ? "" : r[i]!))]);
          for (const r of rules) {
            const m = step.cols.find((c) => c.from === r.col);
            if (m) r.col = m.to;
          }
          changed = before === t.headers.join("\u0001") ? 0 : 1;
          break;
        }
        case "filter": {
          const c = t.headers.indexOf(step.col);
          if (c < 0) throw new Error(`Column “${step.col}” no longer exists`);
          const before = t.rows.length;
          t.rows = t.rows.filter((r) => passes(r[c]!, step.test, step.value));
          changed = before - t.rows.length;
          break;
        }
      }
      log.push({ step, changed });
    } catch (e) {
      log.push({ step, changed: 0, error: (e as Error).message });
    }
  }
  return { table: t, rules, invalid: checkRules(t, rules), log };
}

// ---------- Profiling and suggestions ----------

export type Profile = {
  name: string; index: number; type: ColType; filled: number; empty: number; unique: number;
  examples: string[]; spaceIssues: number; badForType: number;
};

export type Suggestion = { id: string; title: string; detail: string; step: Step; severity: "high" | "medium" | "low" };

export function profile(t: Table): Profile[] {
  return t.headers.map((name, i) => {
    const values = t.rows.map((r) => r[i]!);
    const filled = values.filter((v) => v.trim() !== "");
    const type = typeOf(values);
    const bad =
      type === "number" ? filled.filter((v) => !PLAIN_NUMBER.test(v.trim())).length
      : type === "date" ? filled.filter((v) => !ISO_DATE.test(v.trim())).length
      : type === "email" ? filled.filter((v) => !EMAIL.test(v.trim())).length
      : 0;
    return {
      name, index: i, type, filled: filled.length, empty: values.length - filled.length,
      unique: new Set(filled.map((v) => v.trim().toLowerCase())).size,
      examples: [...new Set(filled)].slice(0, 3),
      spaceIssues: filled.filter((v) => v !== v.replace(/\s+/g, " ").trim()).length,
      badForType: bad,
    };
  });
}

/** Looks at the cleaned table and proposes the next fixes, most important first. */
export function suggest(t: Table, steps: Step[]): Suggestion[] {
  const out: Suggestion[] = [];
  const has = (pred: (s: Step) => boolean) => steps.some(pred);
  const profiles = profile(t);
  const spaces = profiles.reduce((a, p) => a + p.spaceIssues, 0);
  if (spaces) out.push({ id: "trim", title: `${spaces} ${spaces === 1 ? "cell has" : "cells have"} extra spaces`, detail: "Leading, trailing or double spaces break matching and sorting.", step: { op: "trim", col: null }, severity: "medium" });
  const emptyRows = t.rows.filter((r) => r.every((v) => v.trim() === "")).length;
  if (emptyRows) out.push({ id: "empty", title: `${emptyRows} empty ${emptyRows === 1 ? "row" : "rows"}`, detail: "Rows with no values at all.", step: { op: "drop_empty_rows" }, severity: "low" });
  const keys = new Set<string>();
  let dupes = 0;
  for (const r of t.rows) {
    const k = r.map((v) => v.replace(/\s+/g, " ").trim().toLowerCase()).join("\u0001");
    if (r.every((v) => !v.trim())) continue;
    if (keys.has(k)) dupes++;
    else keys.add(k);
  }
  if (dupes) out.push({ id: "dupes", title: `${dupes} duplicate ${dupes === 1 ? "row" : "rows"}`, detail: "Exact copies of another row (ignoring case and spaces).", step: { op: "dedupe", cols: null }, severity: "high" });
  for (const p of profiles) {
    const values = t.rows.map((r) => r[p.index]!).filter((v) => v.trim());
    if (p.type === "number" && p.badForType && !has((s) => s.op === "number" && s.col === p.name)) {
      const comma = values.filter((v) => /\d\.\d{3},\d{1,2}$/.test(v.trim()) || /^\d+,\d{1,2}$/.test(v.trim())).length > values.length / 3;
      out.push({ id: `num:${p.name}`, title: `“${p.name}”: ${p.badForType} numbers stored as text`, detail: `For example “${values.find((v) => !PLAIN_NUMBER.test(v.trim()))}”. Currency signs and separators will be removed.`, step: { op: "number", col: p.name, decimal: comma ? "comma" : "dot" }, severity: "high" });
    }
    if (p.type === "date" && p.badForType && !has((s) => s.op === "date" && s.col === p.name)) {
      const firstBig = values.filter((v) => /^(\d{1,2})[-/.]/.exec(v.trim())?.[1] && +/^(\d{1,2})/.exec(v.trim())![1]! > 12).length;
      const secondBig = values.filter((v) => { const m = /^\d{1,2}[-/.](\d{1,2})[-/.]/.exec(v.trim()); return m && +m[1]! > 12; }).length;
      const order = secondBig > firstBig ? "mdy" : "dmy";
      out.push({ id: `date:${p.name}`, title: `“${p.name}”: ${p.badForType} dates in mixed formats`, detail: `For example “${values.find((v) => !ISO_DATE.test(v.trim()))}”. They will become YYYY-MM-DD (read as ${order === "dmy" ? "day/month" : "month/day"}).`, step: { op: "date", col: p.name, order }, severity: "high" });
    }
    if (p.type === "number" && /date|joined|created|signup|day/i.test(p.name) && values.every((v) => /^\d{5}$/.test(v.trim()))) {
      out.push({ id: `xl:${p.name}`, title: `“${p.name}” looks like Excel date numbers`, detail: `“${values[0]}” would become ${excelSerialToDate(values[0]!)}.`, step: { op: "excel_date", col: p.name }, severity: "medium" });
    }
    if (p.type === "email") {
      if (values.some((v) => v !== v.toLowerCase()) && !has((s) => s.op === "case" && s.col === p.name)) {
        out.push({ id: `lower:${p.name}`, title: `“${p.name}”: emails in mixed case`, detail: "Lowercase emails so the same person is not counted twice.", step: { op: "case", col: p.name, mode: "lower" }, severity: "medium" });
      }
      if (!has((s) => s.op === "rule" && s.col === p.name && s.rule === "email")) {
        out.push({ id: `email:${p.name}`, title: `Check “${p.name}” for invalid emails`, detail: p.badForType ? `${p.badForType} values do not look like emails.` : "Flag any value that is not a valid email.", step: { op: "rule", col: p.name, rule: "email" }, severity: p.badForType ? "high" : "low" });
      }
    }
    if (p.type === "text" && p.unique > 0) {
      const groups = new Map<string, Set<string>>();
      for (const v of values) {
        const k = v.trim().toLowerCase();
        if (!groups.has(k)) groups.set(k, new Set());
        groups.get(k)!.add(v.trim());
      }
      const mixed = [...groups.values()].filter((g) => g.size > 1).length;
      const allCaps = values.filter((v) => v === v.toUpperCase() && /[A-Z]{2}/.test(v)).length;
      const allLower = values.filter((v) => v === v.toLowerCase() && /[a-z]{2}/.test(v)).length;
      if ((mixed || (allCaps && allLower)) && !has((s) => s.op === "case" && s.col === p.name) && /name|city|country|company|first|last|title|state/i.test(p.name)) {
        out.push({ id: `title:${p.name}`, title: `“${p.name}”: inconsistent capitals`, detail: `Mixes values like “${values.find((v) => v === v.toUpperCase() && /[A-Z]{2}/.test(v)) ?? values[0]}”. Title Case makes them match.`, step: { op: "case", col: p.name, mode: "title" }, severity: "medium" });
      }
    }
    if (p.empty && p.empty < t.rows.length && !has((s) => s.op === "rule" && s.col === p.name && s.rule === "required") && /email|id|name|sku|order/i.test(p.name)) {
      out.push({ id: `req:${p.name}`, title: `“${p.name}”: ${p.empty} empty`, detail: "Flag rows where this required field is missing.", step: { op: "rule", col: p.name, rule: "required" }, severity: "medium" });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function isStep(x: unknown): x is Step {
  if (!x || typeof x !== "object") return false;
  const s = x as Record<string, unknown>;
  const str = (v: unknown, max = 200) => typeof v === "string" && v.length <= max;
  switch (s.op) {
    case "trim": return s.col === null || str(s.col);
    case "drop_empty_rows": case "drop_invalid": return true;
    case "dedupe": return s.cols === null || (Array.isArray(s.cols) && s.cols.length <= 50 && s.cols.every((c) => str(c)));
    case "case": return str(s.col) && ["lower", "upper", "title"].includes(s.mode as string);
    case "date": return str(s.col) && ["dmy", "mdy", "ymd"].includes(s.order as string);
    case "number": return str(s.col) && ["dot", "comma"].includes(s.decimal as string);
    case "excel_date": case "drop_col": return str(s.col);
    case "fill": return str(s.col) && str(s.value);
    case "replace": return str(s.col) && str(s.find) && (s.find as string).length > 0 && str(s.replace);
    case "rename": return str(s.col) && str(s.to, 80) && (s.to as string).trim().length > 0;
    case "rule": return str(s.col) && ["required", "email", "number", "date", "unique"].includes(s.rule as string);
    case "map": {
      if (!Array.isArray(s.cols) || s.cols.length < 1 || s.cols.length > 60) return false;
      const tos = new Set<string>();
      for (const c of s.cols as unknown[]) {
        if (!c || typeof c !== "object") return false;
        const m = c as Record<string, unknown>;
        if (!(m.from === null || (str(m.from) && (m.from as string).length > 0))) return false;
        if (!str(m.to, 80) || !(m.to as string).trim() || (m.to as string).startsWith("\u0000")) return false;
        const k = (m.to as string).trim().toLowerCase();
        if (tos.has(k)) return false;
        tos.add(k);
      }
      return true;
    }
    case "filter": return str(s.col) && Object.hasOwn(FILTER_TESTS, s.test as string) && str(s.value);
    default: return false;
  }
}
