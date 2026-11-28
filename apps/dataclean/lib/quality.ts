/**
 * Data quality score, column meanings, recipe-vs-dataset schema comparison and plain-English steps.
 * Free, built-in, pure, unit tested.
 */
import { applyRecipe, profile, type Step } from "./clean.ts";
import type { Table } from "./csv.ts";

// ---------- Quality score ----------

export type Quality = { score: number; completeness: number; validity: number; uniqueness: number; tidiness: number };

/**
 * Score out of 100 = average of four parts:
 *  completeness (filled cells), validity (cells that fit their column type and pass checks),
 *  uniqueness (rows that are not exact duplicates), tidiness (cells without stray spaces).
 */
export function quality(t: Table, steps: Step[] = []): Quality {
  const cells = t.rows.length * t.headers.length;
  if (!cells) return { score: 100, completeness: 100, validity: 100, uniqueness: 100, tidiness: 100 };
  const prof = profile(t);
  const filled = prof.reduce((a, p) => a + p.filled, 0);
  const invalid = applyRecipe(t, steps.filter((s) => s.op === "rule")).invalid;
  const badCells = prof.reduce((a, p) => a + p.badForType, 0) + [...invalid.values()].reduce((a, m) => a + m.size, 0);
  const keys = new Set(t.rows.map((r) => r.map((v) => v.trim().toLowerCase()).join("\u0001")));
  const spaced = prof.reduce((a, p) => a + p.spaceIssues, 0);
  const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
  const q = {
    completeness: pct(filled / cells),
    validity: pct(filled ? 1 - badCells / filled : 1),
    uniqueness: pct(t.rows.length ? keys.size / t.rows.length : 1),
    tidiness: pct(filled ? 1 - spaced / filled : 1),
  };
  return { ...q, score: Math.round((q.completeness + q.validity + q.uniqueness + q.tidiness) / 4) };
}

// ---------- What does each column hold? ----------

const MEANINGS: [string, RegExp, RegExp][] = [
  // [meaning, header pattern, value pattern]
  ["Email address", /e-?mail/i, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/],
  ["Phone number", /phone|mobile|tel/i, /^\+?[\d\s().-]{7,}$/],
  ["Date", /date|joined|created|dob|birth|day/i, /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/],
  ["Money amount", /price|amount|total|cost|revenue|salary|fee|spend/i, /^[$€£₹]?\s?-?\d[\d.,]*$/],
  ["Country", /country|nation/i, /^[A-Za-z .'-]{2,40}$/],
  ["City", /city|town/i, /^[A-Za-z .'-]{2,40}$/],
  ["Postcode", /zip|post ?code|pin ?code/i, /^[A-Z0-9 -]{3,10}$/i],
  ["Identifier", /(^|_|\s)id$|code|sku|ref/i, /^[A-Z0-9_-]+$/i],
  ["Person's name", /name/i, /^[\p{L} .'-]{2,60}$/u],
  ["Yes / no", /active|subscribed|paid|enabled|is_/i, /^(true|false|yes|no|y|n|0|1)$/i],
];

const STRONG = new Set(["Email address", "Phone number", "Date"]);

/** A best guess with how sure it is, from the column name and what most values look like. */
export function interpret(t: Table) {
  return t.headers.map((h, i) => {
    const vals = t.rows.map((r) => r[i]!.trim()).filter(Boolean).slice(0, 500);
    let best = { meaning: "Free text", confidence: 0 };
    for (const [meaning, hRe, vRe] of MEANINGS) {
      const byName = hRe.test(h) ? 0.4 : 0;
      const share = vals.length ? vals.filter((v) => vRe.test(v)).length / vals.length : 0;
      const c = byName + share * 0.6;
      // Loose patterns (names, places, codes) only count when the column name agrees; values alone prove only unmistakable shapes.
      const valuesAlone = STRONG.has(meaning) && share >= 0.8;
      if (c > best.confidence && (byName > 0 || valuesAlone)) best = { meaning, confidence: c };
    }
    const confidence = best.confidence >= 0.85 ? "sure" : best.confidence >= 0.55 ? "likely" : "guess";
    return { column: h, meaning: best.meaning, confidence: best.meaning === "Free text" ? "guess" : confidence };
  });
}

// ---------- Saved recipes on another dataset ----------

/** Which columns a recipe needs, in the order it first uses them (renames make new names available). */
export function recipeColumns(steps: Step[]) {
  const needs: string[] = [];
  const made = new Set<string>();
  const need = (c: string | null | undefined) => { if (c && !made.has(c) && !needs.includes(c)) needs.push(c); };
  for (const s of steps) {
    if ("col" in s) need(s.col);
    if (s.op === "dedupe") s.cols?.forEach(need);
    if (s.op === "rename") made.add(s.to);
    if (s.op === "map") {
      s.cols.forEach((c) => need(c.from));
      s.cols.forEach((c) => made.add(c.to));
    }
  }
  return needs;
}

export function compareSchema(steps: Step[], headers: string[]) {
  const needed = recipeColumns(steps);
  const lower = new Map(headers.map((h) => [h.toLowerCase().trim(), h]));
  const missing = needed.filter((c) => !headers.includes(c));
  return {
    matched: needed.filter((c) => headers.includes(c)),
    missing: missing.map((c) => ({ column: c, similar: lower.get(c.toLowerCase().trim()) ?? null })),
    unused: headers.filter((h) => !needed.includes(h)),
  };
}

/** Points steps at the dataset's own column names where only the capitals/spaces differ. */
export function adaptRecipe(steps: Step[], headers: string[]): Step[] {
  const map = new Map(headers.map((h) => [h.toLowerCase().trim(), h]));
  const fix = (c: string) => (headers.includes(c) ? c : map.get(c.toLowerCase().trim()) ?? c);
  return steps.map((s) => {
    if (s.op === "dedupe") return { ...s, cols: s.cols ? s.cols.map(fix) : null };
    if (s.op === "map") return { ...s, cols: s.cols.map((c) => ({ ...c, from: c.from === null ? null : fix(c.from) })) };
    if ("col" in s && s.col) return { ...s, col: fix(s.col) } as Step;
    return s;
  });
}

// ---------- Plain English → a step ----------

/**
 * Understands short instructions such as:
 *  "title case Name", "make city uppercase", "trim spaces", "remove duplicates", "remove duplicates by email",
 *  "dates in Joined are month first", "rename Phone to Mobile", "replace N/A with nothing in City",
 *  "fill empty Country with Unknown", "remove column Notes", "check email is valid", "remove empty rows",
 *  "remove rows that fail checks", "numbers in Amount use comma decimals".
 */
export function parseInstruction(text: string, headers: string[]): Step | { error: string } {
  const t = text.trim().replace(/\s+/g, " ").replace(/[.!]$/, "");
  const col = (s: string | undefined) => {
    if (!s) return null;
    const c = s.trim().replace(/^(the |column |col )+/i, "").replace(/^["“']|["”']$/g, "").replace(/ column$/i, "");
    return headers.find((h) => h.toLowerCase() === c.toLowerCase()) ?? null;
  };
  const need = (s: string | undefined) => col(s) ?? undefined;
  const missing = (s: string | undefined) => ({ error: `There is no column called “${(s ?? "").trim()}”. Columns: ${headers.join(", ")}.` });
  let m: RegExpMatchArray | null;

  if (/^trim( (all )?spaces)?( everywhere| in every column)?$/i.test(t)) return { op: "trim", col: null };
  if ((m = t.match(/^trim (?:spaces )?in (.+)$/i))) return need(m[1]) ? { op: "trim", col: need(m[1])! } : missing(m[1]);
  if (/^remove (all )?empty rows$/i.test(t)) return { op: "drop_empty_rows" };
  if (/^remove (the )?rows (that|which) fail( the)? checks$/i.test(t)) return { op: "drop_invalid" };
  if (/^remove (all )?duplicate(s| rows)$/i.test(t)) return { op: "dedupe", cols: null };
  if ((m = t.match(/^remove duplicates? by (.+)$/i))) return need(m[1]) ? { op: "dedupe", cols: [need(m[1])!] } : missing(m[1]);
  if ((m = t.match(/^(?:make )?(title ?case|upper ?case|lower ?case|capitali[sz]e) (.+)$/i)) || (m = t.match(/^make (.+) (title ?case|upper ?case|lower ?case|capitali[sz]ed)$/i))) {
    const [mode, name] = /case|capital/i.test(m[1]!) ? [m[1]!, m[2]!] : [m[2]!, m[1]!];
    const c = col(name);
    if (!c) return missing(name);
    return { op: "case", col: c, mode: /upper/i.test(mode) ? "upper" : /lower/i.test(mode) ? "lower" : "title" };
  }
  if ((m = t.match(/^dates? in (.+?) (?:are|is) (day|month|year) first$/i))) {
    const c = col(m[1]);
    return c ? { op: "date", col: c, order: m[2]!.toLowerCase() === "day" ? "dmy" : m[2]!.toLowerCase() === "month" ? "mdy" : "ymd" } : missing(m[1]);
  }
  if ((m = t.match(/^numbers? in (.+?) use (comma|dot) decimals$/i))) {
    const c = col(m[1]);
    return c ? { op: "number", col: c, decimal: m[2]!.toLowerCase() === "comma" ? "comma" : "dot" } : missing(m[1]);
  }
  if ((m = t.match(/^rename (.+?) to (.+)$/i))) {
    const c = col(m[1]);
    const to = m[2]!.trim().replace(/^["“']|["”']$/g, "");
    return c ? (to ? { op: "rename", col: c, to: to.slice(0, 80) } : { error: "Say the new name." }) : missing(m[1]);
  }
  if ((m = t.match(/^replace ["“']?(.+?)["”']? with ["“']?(.*?)["”']? in (.+)$/i))) {
    const c = col(m[3]);
    const rep = /^(nothing|empty|blank)$/i.test(m[2]!) ? "" : m[2]!;
    return c ? { op: "replace", col: c, find: m[1]!, replace: rep } : missing(m[3]);
  }
  if ((m = t.match(/^fill (?:empty |blank )?(.+?) with ["“']?(.+?)["”']?$/i))) {
    const c = col(m[1]);
    return c ? { op: "fill", col: c, value: m[2]!.slice(0, 200) } : missing(m[1]);
  }
  if ((m = t.match(/^(?:remove|delete|drop) (?:the )?column (.+)$/i))) return need(m[1]) ? { op: "drop_col", col: need(m[1])! } : missing(m[1]);
  if ((m = t.match(/^check (.+?) (?:is|are) (?:a )?(valid email|email|number|date|unique|filled in|required|not empty)s?$/i))) {
    const c = col(m[1]);
    const w = m[2]!.toLowerCase();
    const rule = w.includes("email") ? "email" : w === "number" ? "number" : w === "date" ? "date" : w === "unique" ? "unique" : "required";
    return c ? { op: "rule", col: c, rule } : missing(m[1]);
  }
  return { error: "Sorry, I did not understand that. Try “title case Name”, “rename Phone to Mobile” or “remove duplicates by Email”." };
}

/** Adapts a saved recipe to a dataset and leaves out steps whose column does not exist there. */
export function fitRecipe(steps: Step[], headers: string[]) {
  const adapted = adaptRecipe(steps, headers);
  const cols = new Set(headers);
  const keep: Step[] = [];
  const skipped: Step[] = [];
  for (const s of adapted) {
    const needs = s.op === "dedupe" ? s.cols ?? [] : s.op === "map" ? s.cols.flatMap((c) => (c.from ? [c.from] : [])) : "col" in s && s.col ? [s.col] : [];
    if (!needs.every((c) => cols.has(c))) { skipped.push(s); continue; }
    if (s.op === "rename") { cols.delete(s.col); cols.add(s.to); }
    if (s.op === "map") { cols.clear(); s.cols.forEach((c) => cols.add(c.to)); }
    if (s.op === "drop_col") cols.delete(s.col);
    keep.push(s);
  }
  return { steps: keep, skipped };
}
