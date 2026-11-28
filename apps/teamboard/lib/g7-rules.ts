/**
 * G7 rules, pure and unit tested: goals, cycles (sprints), automation rules, workload rebalancing and team analytics.
 * Dates are YYYY-MM-DD strings compared as UTC days, like the rest of TeamBoard.
 */

const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / 86_400_000);

// ---------- Goals ----------
export type GoalHealth = { done: number; total: number; pct: number; state: "done" | "late" | "at-risk" | "on-track" | "empty"; why: string };

/** Progress = share of linked tasks that are done. At risk = target within 7 days and under 70% done. */
export function goalHealth(g: { target_date: string | null }, done: number, total: number, today: string): GoalHealth {
  const pct = total ? Math.round((done / total) * 100) : 0;
  if (!total) return { done, total, pct, state: "empty", why: "No tasks linked yet" };
  if (done === total) return { done, total, pct, state: "done", why: "Every linked task is done" };
  if (g.target_date) {
    const left = daysBetween(today, g.target_date);
    if (left < 0) return { done, total, pct, state: "late", why: `Target passed ${-left} day${left === -1 ? "" : "s"} ago, ${total - done} task${total - done === 1 ? "" : "s"} open` };
    if (left <= 7 && pct < 70) return { done, total, pct, state: "at-risk", why: `${left} day${left === 1 ? "" : "s"} left and only ${pct}% done` };
  }
  return { done, total, pct, state: "on-track", why: `${total - done} task${total - done === 1 ? "" : "s"} to go` };
}

// ---------- Cycles ----------
export type CycleState = "upcoming" | "active" | "finished";
export function cycleState(c: { starts_on: string; ends_on: string }, today: string): CycleState {
  return today < c.starts_on ? "upcoming" : today > c.ends_on ? "finished" : "active";
}

/** Share of the cycle's time that has passed vs share of its work done: "behind" when time runs 20 points ahead of work. */
export function cyclePace(c: { starts_on: string; ends_on: string }, done: number, total: number, today: string) {
  const length = Math.max(1, daysBetween(c.starts_on, c.ends_on) + 1);
  const passed = Math.min(length, Math.max(0, daysBetween(c.starts_on, today) + 1));
  const timePct = Math.round((passed / length) * 100);
  const workPct = total ? Math.round((done / total) * 100) : 0;
  return { timePct, workPct, behind: total > 0 && timePct - workPct >= 20, daysLeft: Math.max(0, length - passed) };
}

export function checkCycleDates(starts: string, ends: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(starts) || !/^\d{4}-\d{2}-\d{2}$/.test(ends)) return "Choose a start and an end date.";
  if (ends < starts) return "The end date must be on or after the start date.";
  if (daysBetween(starts, ends) > 90) return "Keep a cycle to 90 days or less.";
  return null;
}

// ---------- Automation rules ----------
export const RULE_ACTIONS = { assign: "assign it to", priority: "set priority to", label: "add the label" } as const;
export type RuleAction = keyof typeof RULE_ACTIONS;
export const isRuleAction = (x: unknown): x is RuleAction => typeof x === "string" && Object.hasOwn(RULE_ACTIONS, x);

/** "When a task moves to Done, add the label shipped". */
export function describeRule(r: { column: string; action: RuleAction; value: string }, names: Record<string, string> = {}) {
  const v = r.action === "assign" ? names[r.value] ?? "someone who left" : r.value;
  return `When a task moves to ${r.column}, ${RULE_ACTIONS[r.action]} ${v}`;
}

export const cleanLabel = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24);

// ---------- Workload rebalancing (G7b) ----------
export type LoadTask = { id: string; title: string; assignee_id: string; due_date: string | null; priority: string; started: boolean; blocked: boolean };
export type Suggestion = { taskId: string; title: string; from: string; to: string; reason: string };

/**
 * Suggests moving open, not-started, not-blocked tasks from the most loaded person to the least loaded, until the gap
 * is at most 2 tasks. Load = open tasks, with tasks due in the next 7 days counting double (they need time now).
 * High-priority tasks stay with their owner (handing them over mid-crisis costs more than it saves). At most 5 suggestions.
 */
export function rebalance(people: { id: string; name: string }[], tasks: LoadTask[], today: string): Suggestion[] {
  if (people.length < 2) return [];
  const soon = (t: LoadTask) => t.due_date !== null && daysBetween(today, t.due_date) <= 7;
  const load = new Map(people.map((p) => [p.id, 0]));
  for (const t of tasks) if (load.has(t.assignee_id)) load.set(t.assignee_id, load.get(t.assignee_id)! + (soon(t) ? 2 : 1));
  const name = new Map(people.map((p) => [p.id, p.name]));
  const owned = new Map(people.map((p) => [p.id, tasks.filter((t) => t.assignee_id === p.id)]));
  const out: Suggestion[] = [];
  const moved = new Set<string>();
  for (let i = 0; i < 5; i++) {
    const ranked = [...load.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const [hi, hiLoad] = ranked[0]!, [lo, loLoad] = ranked[ranked.length - 1]!;
    const pick = owned.get(hi)!
      .filter((t) => !moved.has(t.id) && !t.started && !t.blocked && t.priority !== "high")
      // Prefer the task whose move narrows the gap the most without flipping it: a due-soon task weighs 2.
      .map((t) => ({ t, w: soon(t) ? 2 : 1 }))
      .filter(({ w }) => hiLoad - w >= loLoad + w - 1)
      .sort((a, b) => b.w - a.w || (a.t.due_date ?? "9999").localeCompare(b.t.due_date ?? "9999"))[0];
    if (!pick || hiLoad - loLoad <= 2) break;
    moved.add(pick.t.id);
    load.set(hi, hiLoad - pick.w);
    load.set(lo, loLoad + pick.w);
    out.push({
      taskId: pick.t.id, title: pick.t.title, from: hi, to: lo,
      reason: `${name.get(hi)} has a load of ${hiLoad}, ${name.get(lo)} has ${loLoad}${pick.w === 2 ? "; due within a week" : ""}; not started yet`,
    });
  }
  return out;
}

// ---------- Team activity analytics (G7b) ----------
/** Monday of the week (UTC) a date falls in. */
export function weekOf(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

/** Last `n` weeks (oldest first): tasks created and finished per week, and finished per person. */
export function weeklyActivity(rows: { created: string; completed: string | null; assignee: string | null }[], today: string, n = 8) {
  const weeks: string[] = [];
  const start = new Date(`${weekOf(today)}T00:00:00Z`);
  for (let i = n - 1; i >= 0; i--) { const w = new Date(start); w.setUTCDate(w.getUTCDate() - 7 * i); weeks.push(w.toISOString().slice(0, 10)); }
  const created = new Map(weeks.map((w) => [w, 0])), done = new Map(weeks.map((w) => [w, 0]));
  const byPerson = new Map<string, number>();
  const durations: number[] = [];
  for (const r of rows) {
    const cw = weekOf(r.created);
    if (created.has(cw)) created.set(cw, created.get(cw)! + 1);
    if (r.completed) {
      const dw = weekOf(r.completed);
      if (done.has(dw)) {
        done.set(dw, done.get(dw)! + 1);
        if (r.assignee) byPerson.set(r.assignee, (byPerson.get(r.assignee) ?? 0) + 1);
        if (r.completed >= r.created) durations.push(daysBetween(r.created, r.completed)); // an impossible pair is skipped, never counted as 0
      }
    }
  }
  durations.sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor((durations.length - 1) / 2)]! : null;
  return { weeks: weeks.map((w) => ({ week: w, created: created.get(w)!, done: done.get(w)! })), byPerson, medianDays: median };
}
