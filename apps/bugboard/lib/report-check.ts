/**
 * Report check: what a developer still needs to reproduce a bug, and a short factual summary.
 * Free, built-in, pure and unit tested. Claude (when a key is set) can only rephrase the summary and add questions.
 */
import { SEVERITY_LABEL, type Severity } from "./meta.ts";

export type CheckBug = {
  title: string; description: string; steps: string; expected: string; actual: string; environment: string;
  severity: Severity; found_in: string | null; from_form: boolean; files: number; images: number;
};

export type Gap = { key: string; problem: string; ask: string };

const UI_WORDS = /\b(button|page|screen|layout|menu|text|colou?r|overlap|cut off|hidden|alignment|dark mode|font|icon|modal|banner)\b/i;
const VAGUE = /\b(doesn'?t work|does not work|not working|broken|an? issue|a problem|bugged|weird)\b/i;
const VERSION = /\d+(\.\d+)+|\b(v\d+|\d{2,}|android|ios|windows|macos|linux)\b/i;

/** Numbered or one-per-line steps: "1. Open…\n2. Click…" → 2 steps. A single sentence counts as 1. */
export function countSteps(steps: string) {
  const lines = steps.split(/\n|(?:^|\s)(?=\d+[.)]\s)/).map((l) => l.trim()).filter((l) => l.length > 2);
  if (lines.length > 1) return lines.length;
  const arrows = steps.split(/→|->|>|\bthen\b/).map((l) => l.trim()).filter(Boolean);
  return Math.max(steps.trim() ? 1 : 0, arrows.length);
}

export function reportGaps(b: CheckBug): Gap[] {
  const gaps: Gap[] = [];
  const steps = countSteps(b.steps);
  const text = `${b.title} ${b.description}`;
  if (!steps) gaps.push({ key: "steps", problem: "No steps to reproduce", ask: "What exactly did you click or type, in order, starting from where you opened the app?" });
  else if (steps === 1 && b.steps.length < 80) gaps.push({ key: "more-steps", problem: "Only one short step", ask: "Could you list each step separately, from opening the app to seeing the problem?" });
  if (!b.expected.trim()) gaps.push({ key: "expected", problem: "No expected result", ask: "What did you expect to happen?" });
  if (!b.actual.trim() && b.description.trim().length < 40) gaps.push({ key: "actual", problem: "Not clear what happened instead", ask: "What happened instead? Was there an error message (please copy it exactly)?" });
  if (!b.environment.trim()) gaps.push({ key: "env", problem: "No browser, device or version", ask: "Which browser or device were you using, and which version of the app?" });
  else if (!VERSION.test(b.environment)) gaps.push({ key: "version", problem: "No version number", ask: "Which version of the browser and app were you using?" });
  if (!b.images && UI_WORDS.test(text)) gaps.push({ key: "screenshot", problem: "No screenshot of a visual problem", ask: "Could you send a screenshot that shows the problem?" });
  if (VAGUE.test(b.description) && b.description.trim().length < 80) gaps.push({ key: "vague", problem: "Description is vague", ask: "Could you describe what you saw on the screen, rather than that it does not work?" });
  if (!b.from_form && !b.found_in) gaps.push({ key: "release", problem: "Release not set", ask: "Which release was this first seen in?" });
  return gaps;
}

/** How many of the main things a reproducible report needs are present. */
export function reportScore(b: CheckBug) {
  const checks = [countSteps(b.steps) >= 2, !!b.expected.trim(), !!b.actual.trim() || b.description.trim().length >= 40,
    !!b.environment.trim() && VERSION.test(b.environment), b.images > 0 || !UI_WORDS.test(`${b.title} ${b.description}`)];
  return { have: checks.filter(Boolean).length, of: checks.length };
}

const firstSentence = (s: string) => (s.trim().split(/(?<=[.!?])\s|\n/)[0] ?? "").trim().replace(/[.!?]?$/, ".");

/** A short factual summary built only from what the report says. */
export function summarize(b: CheckBug) {
  const parts = [`${SEVERITY_LABEL[b.severity]}: ${b.title.replace(/[.!?]$/, "")}.`];
  if (b.description.trim()) parts.push(firstSentence(b.description));
  if (b.expected.trim() && b.actual.trim()) parts.push(`Expected “${b.expected.trim().replace(/\.$/, "")}”, but got “${b.actual.trim().replace(/\.$/, "")}”.`);
  const n = countSteps(b.steps);
  if (n) parts.push(`${n} step${n === 1 ? "" : "s"} to reproduce.`);
  if (b.environment.trim()) parts.push(`Seen on ${b.environment.trim()}.`);
  if (b.files) parts.push(`${b.files} attachment${b.files === 1 ? "" : "s"}.`);
  return parts.join(" ");
}

/** The comment that asks the reporter for what is missing. */
export function questionsComment(gaps: Gap[]) {
  if (!gaps.length) return "";
  return `To help us reproduce this, could you tell us:\n${gaps.map((g) => `- ${g.ask}`).join("\n")}\nThank you!`;
}
