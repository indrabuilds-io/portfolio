/**
 * Free, built-in triage (no AI key needed). Pure functions, unit tested.
 * Used on its own when no AI key is set, and to pick the candidate duplicates that Claude then checks.
 */
import type { Priority } from "./flow.ts";

const RULES: { priority: Priority; words: RegExp; why: string }[] = [
  { priority: "critical", words: /\b(crash(es|ed|ing)?|data loss|lost (my )?data|security|leak(ed|s)?|payments?|checkout|can'?t (pay|order|buy)|500|outage|down for everyone|corrupt(ed)?)\b/i,
    why: "it mentions a crash, payments/checkout, data loss or a server error" },
  { priority: "high", words: /\b(can'?t|cannot|unable|fails?|failed|broken|stuck|log(s)? me out|login|sign[- ]?in|error|not working|does nothing|blocked)\b/i,
    why: "something people need does not work" },
  { priority: "low", words: /\b(typo|spelling|cosmetic|misaligned|alignment|colou?r|font|wording|nice to have|suggestion|tooltip|padding)\b/i,
    why: "it looks cosmetic (text, spacing or styling)" },
];

export function guessPriority(text: string): { priority: Priority; reason: string } {
  for (const r of RULES) {
    const m = r.words.exec(text);
    if (m) return { priority: r.priority, reason: `Looks ${r.priority}: ${r.why} (“${m[0]}”).` };
  }
  return { priority: "medium", reason: "No strong signal found, so medium is a safe start." };
}

const STOP = new Set(
  ("a an the and or but if of to in on at for from by with is are was were be it this that my our your i we you " +
    "when after before then not no can cant does doesnt do did page app button shows show see get when").split(" "),
);

export function terms(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) ?? [];
  // Very light stemming so "uploads", "uploading" and "upload" match.
  return new Set(words.filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));
}

/** Share of words two texts have in common (0 to 1). */
export function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.min(a.size, b.size) * (common / Math.max(a.size, b.size)) ** 0.5;
}

export type Candidate = { ref: string; title: string; text: string; status: string };

/** The most similar other bugs, best first. */
export function similarBugs(text: string, others: Candidate[], limit = 8, min = 0.12) {
  const mine = terms(text);
  return others
    .map((o) => ({ ...o, score: similarity(mine, terms(o.text)) }))
    .filter((o) => o.score >= min)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}

/**
 * Guard for Claude's triage: duplicates are kept only if they are in the candidate list we sent (so the model
 * cannot invent links), at most 3, with titles taken from our own data and text trimmed.
 */
export function acceptDuplicates(dups: { ref: string; why: string }[], candidates: { ref: string; title: string }[]) {
  const byRef = new Map(candidates.map((c) => [c.ref, c]));
  return dups.filter((d) => byRef.has(d.ref)).slice(0, 3).map((d) => ({ ref: d.ref, title: byRef.get(d.ref)!.title, why: d.why.slice(0, 200) }));
}
