/**
 * "My Next Best Action": ranks a person's open tasks and explains why. Free, built-in, pure, unit tested.
 * Also: blocked-task detection, dependency cycle checks and milestone health.
 */

export type NbaTask = {
  id: string; title: string; project_id: string; project_name?: string;
  assignee_id: string | null; due_date: string | null; priority: "low" | "medium" | "high";
  done: boolean; started: boolean; milestone_due?: string | null;
};
export type Dep = { task_id: string; blocked_by_id: string };

/** Whole days from `today` (YYYY-MM-DD, UTC) to `date`. */
export const dayDiff = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86400_000);
export const todayUtc = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** For each task: the open tasks it is waiting for. A task is blocked while that list is not empty. */
export function blockers(tasks: NbaTask[], deps: Dep[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = new Map<string, NbaTask[]>();
  for (const d of deps) {
    const b = byId.get(d.blocked_by_id);
    if (!b || b.done) continue;
    out.set(d.task_id, [...(out.get(d.task_id) ?? []), b]);
  }
  return out;
}

/** Open tasks that are waiting on each task (what finishing it would unblock). */
export function waitingOn(tasks: NbaTask[], deps: Dep[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = new Map<string, NbaTask[]>();
  for (const d of deps) {
    const w = byId.get(d.task_id);
    const b = byId.get(d.blocked_by_id);
    if (!w || !b || w.done || b.done) continue;
    out.set(b.id, [...(out.get(b.id) ?? []), w]);
  }
  return out;
}

/** True when "task waits for blockedBy" would close a loop (blockedBy already waits for task, directly or not). */
export function wouldCycle(deps: Dep[], taskId: string, blockedById: string) {
  if (taskId === blockedById) return true;
  const next = new Map<string, string[]>();
  for (const d of deps) next.set(d.task_id, [...(next.get(d.task_id) ?? []), d.blocked_by_id]);
  const seen = new Set<string>();
  const stack = [blockedById];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...(next.get(cur) ?? []));
  }
  return false;
}

export type Ranked = { task: NbaTask; score: number; reasons: string[]; unblocks: NbaTask[] };

/**
 * Ranks the person's open, unblocked tasks. Points: late (100 + 5/day), due today (80), due in 1–3 days (60 − 10/day),
 * priority (high 30, medium 15), unblocks others (20 each), already started (10), its milestone is due within 7 days (15).
 */
export function rankNextActions(tasks: NbaTask[], deps: Dep[], me: string, today: string) {
  const blocked = blockers(tasks, deps);
  const waits = waitingOn(tasks, deps);
  const mine = tasks.filter((t) => t.assignee_id === me && !t.done);
  const ranked: Ranked[] = [];
  for (const t of mine) {
    if (blocked.has(t.id)) continue;
    let score = 0;
    const reasons: string[] = [];
    if (t.due_date) {
      const d = dayDiff(t.due_date, today);
      if (d < 0) { score += 100 + 5 * -d; reasons.push(`${-d} day${d === -1 ? "" : "s"} late`); }
      else if (d === 0) { score += 80; reasons.push("Due today"); }
      else if (d <= 3) { score += 60 - 10 * d; reasons.push(d === 1 ? "Due tomorrow" : `Due in ${d} days`); }
    }
    if (t.priority === "high") { score += 30; reasons.push("High priority"); }
    else if (t.priority === "medium") score += 15;
    const u = waits.get(t.id) ?? [];
    if (u.length) { score += 20 * u.length; reasons.push(`Unblocks ${u.length} task${u.length === 1 ? "" : "s"}`); }
    if (t.started) { score += 10; reasons.push("Already in progress"); }
    if (t.milestone_due) {
      const m = dayDiff(t.milestone_due, today);
      if (m <= 7) { score += 15; reasons.push(m < 0 ? "Its milestone is past due" : `Milestone due in ${m} day${m === 1 ? "" : "s"}`); }
    }
    if (reasons.length === 0) reasons.push("Nothing urgent — a good time to make progress");
    ranked.push({ task: t, score, reasons, unblocks: u });
  }
  ranked.sort((a, b) => b.score - a.score || (a.task.due_date ?? "9999").localeCompare(b.task.due_date ?? "9999") || a.task.title.localeCompare(b.task.title));
  return {
    next: ranked,
    blocked: mine.filter((t) => blocked.has(t.id)).map((t) => ({ task: t, by: blocked.get(t.id)! })),
    deadlines: mine
      .filter((t) => t.due_date && dayDiff(t.due_date, today) <= 7)
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!)),
  };
}

export type MilestoneHealth = { total: number; done: number; pct: number; state: "done" | "late" | "at-risk" | "on-track" | "empty"; why: string };

/**
 * Milestone health: late if past due with open work; at risk if due within 7 days and less than
 * (100% − 10% per remaining day) of its tasks are done, or any of its open tasks is blocked.
 */
export function milestoneHealth(m: { due_date: string | null }, tasks: { done: boolean; blocked: boolean }[], today: string): MilestoneHealth {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  if (!total) return { total, done, pct, state: "empty", why: "add tasks with a task's Milestone field" };
  if (done === total) return { total, done, pct, state: "done", why: "All tasks done" };
  const open = total - done;
  if (m.due_date) {
    const d = dayDiff(m.due_date, today);
    if (d < 0) return { total, done, pct, state: "late", why: `${-d} day${d === -1 ? "" : "s"} past due, ${open} open` };
    const blocked = tasks.filter((t) => !t.done && t.blocked).length;
    if (d <= 7 && blocked) return { total, done, pct, state: "at-risk", why: `${blocked} blocked task${blocked === 1 ? "" : "s"}, due in ${d} day${d === 1 ? "" : "s"}` };
    if (d <= 7 && pct < 100 - 10 * d) return { total, done, pct, state: "at-risk", why: `${open} open with ${d} day${d === 1 ? "" : "s"} left` };
  }
  return { total, done, pct, state: "on-track", why: `${open} open` };
}
