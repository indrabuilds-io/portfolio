/**
 * Free, built-in document insights (no AI key needed). Pure functions, unit tested.
 * - summary: the 3 most representative sentences, in their original order (extractive, never invented)
 * - category: keyword rules
 * - facts: amounts, dates, durations, percentages and emails found by pattern, with their page
 */

export const CATEGORIES = ["Contract", "Policy", "Report", "Plan", "Checklist", "Invoice", "Other"] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (v: unknown): v is Category => CATEGORIES.includes(v as Category);

export type Fact = { label: string; value: string; page: number; verified: boolean };
export type Insights = { summary: string; category: Category; facts: Fact[] };

const STOP = new Set(
  ("a an the and or but if of to in on at for from by with is are was were be been it its this that these those as " +
    "we our you your they their he she his her not no can may must will shall should would could than then there here " +
    "all any each per also more most other such into over under up out about after before").split(" "),
);

const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z0-9']+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 2);

export function sentences(text: string) {
  // PDF text breaks lines in the middle of sentences: rejoin the lines of each paragraph first.
  // Headings ("# …") and list items stay separate.
  const units = text.split(/\n\s*\n/).flatMap((para) => {
    const out: string[] = [];
    const lines = para.split("\n").map((l) => l.trim());
    for (const [i, t] of lines.entries()) {
      if (!t || t.startsWith("#")) continue;
      // PDF headings are plain short lines: no end punctuation, right after a finished sentence (or at the start),
      // and the next line starts a new sentence (a wrapped sentence continues in lowercase instead).
      const afterSentence = !out.length || /[.!?:]$/.test(out[out.length - 1]!);
      const next = lines.slice(i + 1).find(Boolean) ?? "";
      const nextStartsNew = !next || /^[A-Z0-9#*•-]/.test(next);
      if (afterSentence && nextStartsNew && !/[.!?,;:]$/.test(t) && t.split(/\s+/).length <= 6 && !/^[-*•]\s/.test(t)) continue;
      if (/^[-*•]\s/.test(t) || !out.length) out.push(t.replace(/^[-*•]\s*/, ""));
      else out[out.length - 1] += ` ${t}`;
    }
    return out;
  });
  return units
    .flatMap((u) => u.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
    .map((x) => x.trim())
    .filter((x) => x.length >= 25 && /[a-z]/i.test(x));
}

export function builtInSummary(text: string, max = 3) {
  const all = sentences(text);
  if (all.length <= max) return all.join(" ");
  const freq = new Map<string, number>();
  for (const w of words(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scored = all.map((s, i) => {
    const ws = words(s);
    const score = ws.reduce((a, w) => a + (freq.get(w) ?? 0), 0) / Math.pow(Math.max(ws.length, 1), 0.6);
    return { s, i, score: score + (i === 0 ? 0.5 : 0) }; // the opening sentence usually says what the document is
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, max).sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
}

const CATEGORY_WORDS: [Category, RegExp][] = [
  ["Contract", /\b(agreement|contract|parties|party|terminat\w*|liability|governing law|services agreement|lease)\b/gi],
  ["Policy", /\b(policy|policies|employees?|must|allowed|not allowed|prohibited|reimburs\w*|guidelines?)\b/gi],
  ["Report", /\b(report|revenue|quarter|q[1-4]|results|growth|year over year|kpis?|churn)\b/gi],
  ["Plan", /\b(roadmap|plan|milestones?|launch|timeline|goals?|next year|phase)\b/gi],
  ["Checklist", /\b(checklist|to do|step \d+)\b/gi],
  ["Invoice", /\b(invoice|amount due|bill to|payment terms|tax)\b/gi],
];

export function builtInCategory(title: string, text: string): Category {
  const all = `${title} ${title} ${text}`; // the title counts twice
  let best: Category = "Other";
  let bestN = 1; // at least two matching words before choosing a category
  for (const [c, re] of CATEGORY_WORDS) {
    const n = all.match(re)?.length ?? 0;
    const bullets = c === "Checklist" ? (text.match(/^\s*[-*]\s+/gm)?.length ?? 0) / 2 : 0;
    if (n + bullets > bestN) {
      best = c;
      bestN = n + bullets;
    }
  }
  return best;
}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const PATTERNS: [string, RegExp][] = [
  ["Amount", /(?:(?:USD|EUR|GBP|INR)\s?|[$€£₹])\d[\d,]*(?:\.\d+)?(?:\s?(?:million|k))?|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|INR)\b/g],
  ["Date", new RegExp(`\\b(?:\\d{1,2}\\s(?:${MONTHS})\\s\\d{4}|(?:${MONTHS})\\s\\d{1,2},?\\s\\d{4}|\\d{4}-\\d{2}-\\d{2}|Q[1-4]\\s\\d{4})\\b`, "g")],
  ["Duration", /\b\d+\s?(?:business\s)?(?:days?|weeks?|months?|years?|hours?)\b/g],
  ["Percentage", /\b\d+(?:\.\d+)?\s?%/g],
  ["Email", /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g],
];

/** The few words before a match, as a readable label: "Hotel costs are limited to" → "Hotel costs". */
function labelFor(page: string, index: number, kind: string) {
  const before = page.slice(Math.max(0, index - 60), index).split(/[.!?\n:]/).pop() ?? "";
  const ws = before.trim().split(/\s+/).filter((w) => !STOP.has(w.toLowerCase()) && /[a-z]/i.test(w));
  const label = ws.slice(-3).join(" ").replace(/[,(]$/, "");
  return label ? `${kind}: ${label}` : kind;
}

export function builtInFacts(pages: string[], max = 12): Fact[] {
  const out: Fact[] = [];
  const seen = new Set<string>();
  pages.forEach((page, p) => {
    for (const [kind, re] of PATTERNS) {
      for (const m of page.matchAll(re)) {
        const value = m[0].trim();
        const key = `${kind}:${value.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ label: labelFor(page, m.index ?? 0, kind), value, page: p + 1, verified: true });
      }
    }
  });
  return out.slice(0, max);
}

/** True when the value really appears in the document text (spacing, case and thousands commas ignored). */
export function appearsIn(value: string, text: string) {
  const norm = (s: string) => s.toLowerCase().replace(/[\s,]+/g, "");
  const v = norm(value);
  return v.length > 0 && norm(text).includes(v);
}

export function builtInInsights(title: string, pages: string[]): Insights {
  const text = pages.join("\n\n");
  return { summary: builtInSummary(text) || "This document has no readable text.", category: builtInCategory(title, text), facts: builtInFacts(pages) };
}

/**
 * Guard for Claude's key facts: keep at most 10, clamp the page, and mark a fact verified only if its value
 * really appears on the page Claude named (or anywhere in the document when the page number is off).
 */
export function checkAiFacts(facts: { label: string; value: string; page: number }[], pages: string[]): Fact[] {
  const all = pages.join("\n");
  return facts.slice(0, 10).map((f) => {
    const page = Number.isInteger(f.page) && f.page >= 1 && f.page <= pages.length ? f.page : 0;
    const verified = page ? appearsIn(f.value, pages[page - 1]!) || appearsIn(f.value, all) : appearsIn(f.value, all);
    return { label: f.label.slice(0, 60), value: f.value.slice(0, 120), page: page || 1, verified };
  });
}

/** Guard for Claude's answers: true only when it cites at least one passage that was really retrieved ([n]). */
export const citesSources = (text: string, sourceNumbers: number[]) =>
  [...text.matchAll(/\[(\d+)\]/g)].some((m) => sourceNumbers.includes(Number(m[1])));

/**
 * A detected fact's label as a custom-field key (G5). Labels read "Kind: context" ("Duration: success goals first"), and a
 * custom-field key cannot contain ":" (it separates key and value), so → "Duration (success goals first)". Max 40 characters.
 */
export function fieldKey(label: string): string {
  const [kind = "", ...rest] = label.split(":");
  const ctx = rest.join(" ").replace(/\s+/g, " ").trim();
  const k = kind.replace(/\s+/g, " ").trim();
  const key = ctx ? `${k} (${ctx})` : k;
  return key.length > 40 ? `${key.slice(0, 39).trimEnd()}…` : key;
}
