import { describe, expect, it } from "vitest";
import { blockers, milestoneHealth, rankNextActions, wouldCycle, type NbaTask } from "../lib/next-action.ts";

const today = "2026-11-24";
const t = (id: string, o: Partial<NbaTask> = {}): NbaTask => ({
  id, title: id, project_id: "p", assignee_id: "me", due_date: null, priority: "medium", done: false, started: false, ...o,
});

describe("next best action", () => {
  it("puts late and due-today work first and says why", () => {
    const r = rankNextActions([
      t("later", { due_date: "2026-12-20", priority: "high" }),
      t("late", { due_date: "2026-11-22" }),
      t("today", { due_date: today, priority: "low" }),
    ], [], "me", today);
    expect(r.next.map((x) => x.task.id)).toEqual(["late", "today", "later"]);
    expect(r.next[0]!.reasons).toContain("2 days late");
    expect(r.next[1]!.reasons).toContain("Due today");
  });

  it("leaves out blocked tasks and lists them with their blockers", () => {
    const tasks = [t("a"), t("b", { assignee_id: "other" }), t("c", { done: true })];
    const r = rankNextActions(tasks, [{ task_id: "a", blocked_by_id: "b" }], "me", today);
    expect(r.next).toEqual([]);
    expect(r.blocked[0]!.by.map((x) => x.id)).toEqual(["b"]);
    // A finished blocker no longer blocks.
    expect(blockers(tasks, [{ task_id: "a", blocked_by_id: "c" }]).size).toBe(0);
  });

  it("ranks work that unblocks teammates higher", () => {
    const tasks = [t("plain"), t("key"), t("theirs", { assignee_id: "other" })];
    const r = rankNextActions(tasks, [{ task_id: "theirs", blocked_by_id: "key" }], "me", today);
    expect(r.next[0]!.task.id).toBe("key");
    expect(r.next[0]!.reasons).toContain("Unblocks 1 task");
  });

  it("ignores other people's and finished tasks", () => {
    const r = rankNextActions([t("x", { assignee_id: "other" }), t("y", { done: true })], [], "me", today);
    expect(r.next).toEqual([]);
  });
});

describe("dependencies", () => {
  it("refuses loops, including longer ones", () => {
    const deps = [{ task_id: "b", blocked_by_id: "a" }, { task_id: "c", blocked_by_id: "b" }];
    expect(wouldCycle(deps, "a", "c")).toBe(true); // a ← c ← b ← a
    expect(wouldCycle(deps, "a", "a")).toBe(true);
    expect(wouldCycle(deps, "c", "a")).toBe(false);
  });
});

describe("milestone health", () => {
  const open = { done: false, blocked: false };
  const done = { done: true, blocked: false };
  it("knows late, at risk, on track and done", () => {
    expect(milestoneHealth({ due_date: "2026-11-20" }, [open, done], today).state).toBe("late");
    expect(milestoneHealth({ due_date: "2026-11-26" }, [open, open, done], today).state).toBe("at-risk");
    expect(milestoneHealth({ due_date: "2026-11-26" }, [done, done, done, done, done, done, done, done, done, open], today).state).toBe("on-track");
    expect(milestoneHealth({ due_date: "2026-12-30" }, [open], today).state).toBe("on-track");
    expect(milestoneHealth({ due_date: "2026-11-28" }, [{ done: false, blocked: true }, done, done, done, done, done, done, done, done, done], today).state).toBe("at-risk");
    expect(milestoneHealth({ due_date: null }, [done], today).state).toBe("done");
    expect(milestoneHealth({ due_date: null }, [], today).state).toBe("empty");
  });
});
