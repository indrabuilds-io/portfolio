/**
 * Project health, deadline risk, a plain summary and task drafting from a sentence.
 * Free, built-in, pure, unit tested. Claude can write the summary / drafts when a key is set.
 */
import { dayDiff, type Dep } from "./next-action.ts";

export type RTask = {
  id: string; title: string; done: boolean; started: boolean; due_date: string | null; priority: "low" | "medium" | "high";
  assignee_id: string | null; assignee_name: string | null; checks_total: number; checks_done: number;
  created_at: string; completed_at: string | null;
};

/** Finished in the last 7 days (today counts; dayDiff(today, x) = days since x). */
const finishedWithin7 = (completed: string | null, today: string) => {
  if (!completed) return false;
  const ago = dayDiff(today, completed.slice(0, 10));
  return ago >= 0 && ago <= 7;
};

export type Risk = { task: RTask; level: "high" | "medium"; reasons: string[] };

/**
 * Open tasks due within 7 days (or late) that look unlikely to finish on time, with the reasons.
 * Reasons: late, blocked, nobody assigned, not started with ≤2 days left, checklist behind (less done than time used),
 * owner overloaded (more than 6 open tasks).
 */
export function deadlineRisks(tasks: RTask[], deps: Dep[], today: string): Risk[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const blocked = new Set(deps.filter((d) => byId.get(d.blocked_by_id) && !byId.get(d.blocked_by_id)!.done).map((d) => d.task_id));
  const load = new Map<string, number>();
  for (const t of tasks) if (!t.done && t.assignee_id) load.set(t.assignee_id, (load.get(t.assignee_id) ?? 0) + 1);
  const out: Risk[] = [];
  for (const t of tasks) {
    if (t.done || !t.due_date) continue;
    const left = dayDiff(t.due_date, today);
    if (left > 7) continue;
    const reasons: string[] = [];
    if (left < 0) reasons.push(`${-left} day${left === -1 ? "" : "s"} late`);
    if (blocked.has(t.id)) reasons.push("Blocked by unfinished work");
    if (!t.assignee_id) reasons.push("Nobody is assigned");
    if (!t.started && left <= 2 && left >= 0) reasons.push(left === 0 ? "Due today and not started" : `Not started, due in ${left} day${left === 1 ? "" : "s"}`);
    if (t.checks_total > 0 && left >= 0) {
      // dayDiff(a, b) = days from b to a. Share of the time between creation and due date that has passed.
      const total = Math.max(1, dayDiff(t.due_date, t.created_at.slice(0, 10)));
      const used = Math.min(1, Math.max(0, dayDiff(today, t.created_at.slice(0, 10)) / total));
      const progress = t.checks_done / t.checks_total;
      if (used - progress >= 0.4) reasons.push(`Checklist ${t.checks_done}/${t.checks_total} with ${left} day${left === 1 ? "" : "s"} left`);
    }
    if (t.assignee_id && (load.get(t.assignee_id) ?? 0) > 6) reasons.push(`${t.assignee_name ?? "Owner"} has ${load.get(t.assignee_id)} open tasks`);
    if (!reasons.length) continue;
    const high = left < 0 || blocked.has(t.id) || reasons.length >= 2 || (left <= 1 && !t.started);
    out.push({ task: t, level: high ? "high" : "medium", reasons });
  }
  return out.sort((a, b) => (a.level === b.level ? a.task.due_date!.localeCompare(b.task.due_date!) : a.level === "high" ? -1 : 1));
}

export type Health = { score: number; state: "healthy" | "attention" | "at-risk"; factors: { label: string; points: number }[] };

/**
 * Health score out of 100. Starts at 100 and loses points for: late tasks (8 each, max 40), blocked tasks (5 each, max 20),
 * high-risk deadlines (4 each, max 16), late milestones (10 each) and at-risk milestones (5 each), and no work finished
 * in the last 7 days while tasks are open (10). 75+ healthy, 50–74 needs attention, below 50 at risk.
 */
export function projectHealth(
  tasks: RTask[], risks: Risk[], milestones: { state: string }[], blockedCount: number, today: string,
): Health {
  const factors: { label: string; points: number }[] = [];
  const open = tasks.filter((t) => !t.done);
  const late = open.filter((t) => t.due_date && dayDiff(t.due_date, today) < 0).length;
  if (late) factors.push({ label: `${late} late task${late === 1 ? "" : "s"}`, points: -Math.min(40, late * 8) });
  if (blockedCount) factors.push({ label: `${blockedCount} blocked task${blockedCount === 1 ? "" : "s"}`, points: -Math.min(20, blockedCount * 5) });
  const hi = risks.filter((r) => r.level === "high" && r.task.due_date && dayDiff(r.task.due_date, today) >= 0).length;
  if (hi) factors.push({ label: `${hi} deadline${hi === 1 ? "" : "s"} at high risk`, points: -Math.min(16, hi * 4) });
  const msLate = milestones.filter((m) => m.state === "late").length;
  const msRisk = milestones.filter((m) => m.state === "at-risk").length;
  if (msLate) factors.push({ label: `${msLate} milestone${msLate === 1 ? "" : "s"} late`, points: -10 * msLate });
  if (msRisk) factors.push({ label: `${msRisk} milestone${msRisk === 1 ? "" : "s"} at risk`, points: -5 * msRisk });
  const doneWeek = tasks.filter((t) => finishedWithin7(t.completed_at, today)).length;
  if (open.length && !doneWeek) factors.push({ label: "Nothing finished in the last 7 days", points: -10 });
  const score = Math.max(0, 100 + factors.reduce((a, f) => a + f.points, 0));
  return { score, state: score >= 75 ? "healthy" : score >= 50 ? "attention" : "at-risk", factors };
}

/** Tasks finished per week for the last `weeks` weeks (oldest first), and tasks created in the same weeks. */
export function weeklyProgress(tasks: RTask[], today: string, weeks = 6) {
  const out: { label: string; done: number; created: number }[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = new Date(Date.parse(today) - w * 7 * 86400_000);
    const start = new Date(end.getTime() - 6 * 86400_000);
    const s = start.toISOString().slice(0, 10), e = end.toISOString().slice(0, 10);
    const inWeek = (d: string | null) => !!d && d.slice(0, 10) >= s && d.slice(0, 10) <= e;
    out.push({
      label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(start),
      done: tasks.filter((t) => inWeek(t.completed_at)).length,
      created: tasks.filter((t) => inWeek(t.created_at)).length,
    });
  }
  return out;
}

/** A short, factual summary built only from the numbers (never invents anything). */
export function builtInProjectSummary(p: { name: string }, tasks: RTask[], health: Health, risks: Risk[], today: string) {
  const open = tasks.filter((t) => !t.done);
  const done = tasks.length - open.length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const doneWeek = tasks.filter((t) => finishedWithin7(t.completed_at, today)).length;
  const parts = [`${p.name} is ${pct}% done: ${done} of ${tasks.length} tasks finished, ${doneWeek} in the last 7 days.`];
  if (health.factors.length) parts.push(`Watch out for ${health.factors.slice(0, 3).map((f) => f.label.toLowerCase()).join(", ")}.`);
  else parts.push("Nothing is late or blocked.");
  const top = risks.find((r) => r.level === "high");
  if (top) parts.push(`Most urgent: “${top.task.title}” (${top.reasons[0]!.toLowerCase()}).`);
  return parts.join(" ");
}

// ---------- Drafting tasks from a sentence ----------

export type Draft = { title: string; due_date: string | null; priority: "low" | "medium" | "high"; assignee: string | null };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10);

/** Finds a due date phrase: today, tomorrow, in N days/weeks, next week, by/on <weekday>, end of week/month, or 2026-12-01. */
export function parseDue(text: string, today: string): { date: string; match: string } | null {
  const t = text.toLowerCase();
  let m: RegExpMatchArray | null;
  if ((m = t.match(/\b(\d{4}-\d{2}-\d{2})\b/)) && !Number.isNaN(Date.parse(m[1]!))) return { date: m[1]!, match: m[0] };
  if ((m = t.match(/\b(by |due )?today\b/))) return { date: today, match: m[0] };
  if ((m = t.match(/\b(by |due )?tomorrow\b/))) return { date: addDays(today, 1), match: m[0] };
  if ((m = t.match(/\bin (\d{1,3}) (day|days|week|weeks)\b/))) return { date: addDays(today, Number(m[1]) * (m[2]!.startsWith("week") ? 7 : 1)), match: m[0] };
  if ((m = t.match(/\b(by )?next week\b/))) return { date: addDays(today, 7), match: m[0] };
  if ((m = t.match(/\b(by )?(the )?end of (the )?week\b/))) {
    const dow = new Date(today).getUTCDay();
    return { date: addDays(today, (5 - dow + 7) % 7), match: m[0] };
  }
  if ((m = t.match(/\b(by )?(the )?end of (the )?month\b/))) {
    const d = new Date(today);
    return { date: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10), match: m[0] };
  }
  if ((m = t.match(new RegExp(`\\b(by |on |due |this |next )?(${WEEKDAYS.join("|")})\\b`)))) {
    const target = WEEKDAYS.indexOf(m[2]!);
    let diff = (target - new Date(today).getUTCDay() + 7) % 7;
    if (diff === 0 || m[1]?.trim() === "next") diff += 7;
    return { date: addDays(today, diff), match: m[0] };
  }
  return null;
}

const tidy = (s: string) => {
  const c = s.replace(/\s+/g, " ").replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "").trim();
  return c ? c[0]!.toUpperCase() + c.slice(1) : "";
};

/**
 * Turns a sentence into task drafts. Splits on new lines, ";", ", and", " and then", " then ", and " and " between
 * actions; picks up a due phrase, "urgent/asap/important" (high) or "when possible/someday" (low), and "@Name" or "for Name".
 * A shared due phrase at the very end ("…, all by Friday") applies to every task without its own date.
 */
export function draftTasks(text: string, people: { id: string; name: string }[], today: string): Draft[] {
  const src = text.replace(/\u0000/g, "").slice(0, 2000);
  let shared: string | null = null;
  const tail = src.match(/,?\s*(all |everything )?(by|before|due) ([a-z0-9 -]+)\.?\s*$/i);
  const body = tail && /^(all |everything )/i.test(tail[1] ?? "") ? src.slice(0, tail.index) : src;
  if (body !== src) shared = parseDue(`${tail![2]} ${tail![3]}`, today)?.date ?? null;
  const pieces = body
    .split(/\n|;|,\s*and\s+|\s+and then\s+|,?\s+then\s+|,\s+|\s+and\s+(?=[a-z]+\b)/i)
    .map((s) => s.trim()).filter((s) => s.length >= 3);
  const out: Draft[] = [];
  for (let piece of pieces.slice(0, 15)) {
    let priority: Draft["priority"] = "medium";
    if (/\b(urgent|asap|important|critical)\b/i.test(piece)) { priority = "high"; piece = piece.replace(/\b(urgent(ly)?|asap|important|critical)\b:?/gi, ""); }
    else if (/\b(when possible|someday|low priority|nice to have)\b/i.test(piece)) { priority = "low"; piece = piece.replace(/\b(when possible|someday|low priority|nice to have)\b/gi, ""); }
    let assignee: string | null = null;
    for (const p of [...people].sort((a, b) => b.name.length - a.name.length)) {
      const first = p.name.split(/\s+/)[0]!;
      const re = new RegExp(`(?:@|\\bfor |\\bask |\\bassign(?:ed)? to )(${p.name}|${first})\\b`, "i");
      const m = piece.match(re);
      if (m) { assignee = p.id; piece = piece.replace(m[0], m[0].toLowerCase().startsWith("ask") ? "Ask " + m[1] : ""); break; }
    }
    const due = parseDue(piece, today);
    if (due) piece = piece.replace(new RegExp(due.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "");
    const title = tidy(piece.replace(/\b(we need to|we should|i need to|please|also)\b/gi, ""));
    if (title.length >= 3) out.push({ title: title.slice(0, 200), due_date: due?.date ?? shared, priority, assignee });
  }
  return out;
}
