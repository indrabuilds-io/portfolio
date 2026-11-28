import { describe, expect, it } from "vitest";
import { checkCycleDates, cyclePace, cycleState, describeRule, goalHealth, rebalance, weekOf, weeklyActivity, type LoadTask } from "../lib/g7-rules.ts";

const today = "2026-11-26"; // a Thursday

describe("goals", () => {
  it("progress, done, late, at risk, on track, empty", () => {
    expect(goalHealth({ target_date: null }, 0, 0, today).state).toBe("empty");
    expect(goalHealth({ target_date: "2026-12-31" }, 4, 4, today)).toMatchObject({ state: "done", pct: 100 });
    expect(goalHealth({ target_date: "2026-11-20" }, 1, 4, today)).toMatchObject({ state: "late", why: "Target passed 6 days ago, 3 tasks open" });
    expect(goalHealth({ target_date: "2026-11-30" }, 1, 4, today)).toMatchObject({ state: "at-risk", why: "4 days left and only 25% done" });
    expect(goalHealth({ target_date: "2026-11-30" }, 3, 4, today).state).toBe("on-track"); // 75% done
    expect(goalHealth({ target_date: "2027-03-01" }, 0, 4, today).state).toBe("on-track");
  });
});

describe("cycles", () => {
  it("state by date and pace", () => {
    expect(cycleState({ starts_on: "2026-11-30", ends_on: "2026-12-13" }, today)).toBe("upcoming");
    expect(cycleState({ starts_on: "2026-11-23", ends_on: "2026-12-06" }, today)).toBe("active");
    expect(cycleState({ starts_on: "2026-11-09", ends_on: "2026-11-22" }, today)).toBe("finished");
    // Day 4 of 14 → 29% of time; 0 of 5 done → behind by 29 points
    expect(cyclePace({ starts_on: "2026-11-23", ends_on: "2026-12-06" }, 0, 5, today)).toEqual({ timePct: 29, workPct: 0, behind: true, daysLeft: 10 });
    expect(cyclePace({ starts_on: "2026-11-23", ends_on: "2026-12-06" }, 2, 5, today).behind).toBe(false);
  });
  it("checks dates", () => {
    expect(checkCycleDates("2026-12-01", "2026-11-30")).toMatch(/on or after/);
    expect(checkCycleDates("2026-01-01", "2026-06-01")).toMatch(/90 days/);
    expect(checkCycleDates("x", "2026-01-01")).toMatch(/Choose/);
    expect(checkCycleDates("2026-11-23", "2026-12-06")).toBeNull();
  });
});

describe("automation rules", () => {
  it("reads like a sentence", () => {
    expect(describeRule({ column: "Done", action: "label", value: "shipped" })).toBe("When a task moves to Done, add the label shipped");
    expect(describeRule({ column: "Review", action: "assign", value: "u1" }, { u1: "Mei" })).toBe("When a task moves to Review, assign it to Mei");
    expect(describeRule({ column: "Review", action: "assign", value: "gone" })).toBe("When a task moves to Review, assign it to someone who left");
  });
});

describe("workload rebalancing", () => {
  const t = (id: string, who: string, extra: Partial<LoadTask> = {}): LoadTask =>
    ({ id, title: `Task ${id}`, assignee_id: who, due_date: null, priority: "medium", started: false, blocked: false, ...extra });
  const people = [{ id: "a", name: "Ana" }, { id: "b", name: "Ben" }];
  it("moves not-started work from the busiest to the least busy until the gap is small", () => {
    const tasks = [t("1", "a"), t("2", "a"), t("3", "a"), t("4", "a"), t("5", "a"), t("6", "a")];
    const s = rebalance(people, tasks, today);
    expect(s.length).toBe(2); // 6/0 → 5/1 → 4/2 (gap 2: stop)
    expect(s.every((x) => x.from === "a" && x.to === "b")).toBe(true);
    expect(s[0]!.reason).toBe("Ana has a load of 6, Ben has 0; not started yet");
  });
  it("never suggests started, blocked or high-priority tasks", () => {
    const tasks = [t("1", "a", { started: true }), t("2", "a", { blocked: true }), t("3", "a", { priority: "high" }), t("4", "a", { started: true }), t("5", "a", { started: true })];
    expect(rebalance(people, tasks, today)).toEqual([]);
  });
  it("counts tasks due within a week double", () => {
    const tasks = [t("1", "a", { due_date: "2026-11-28" }), t("2", "a", { due_date: "2026-11-29" }), t("3", "b")];
    const s = rebalance(people, tasks, today); // load a = 4, b = 1
    expect(s).toHaveLength(1);
    expect(s[0]!.reason).toContain("due within a week");
  });
  it("nothing to do for one person or a balanced team", () => {
    expect(rebalance([people[0]!], [t("1", "a")], today)).toEqual([]);
    expect(rebalance(people, [t("1", "a"), t("2", "b")], today)).toEqual([]);
  });
});

describe("team analytics", () => {
  it("weeks start on Monday and count created / done / per person", () => {
    expect(weekOf("2026-11-26")).toBe("2026-11-23");
    expect(weekOf("2026-11-23")).toBe("2026-11-23");
    const a = weeklyActivity([
      { created: "2026-11-24", completed: "2026-11-26", assignee: "a" },
      { created: "2026-11-17", completed: "2026-11-25", assignee: "b" },
      { created: "2026-11-18", completed: null, assignee: "a" },
      { created: "2026-01-01", completed: "2026-01-02", assignee: "a" }, // outside the window
    ], today, 2);
    expect(a.weeks).toEqual([{ week: "2026-11-16", created: 2, done: 0 }, { week: "2026-11-23", created: 1, done: 2 }]);
    expect(Object.fromEntries(a.byPerson)).toEqual({ a: 1, b: 1 });
    expect(a.medianDays).toBe(2); // durations 2 and 8 → lower middle
  });
});

describe("team analytics: bad data", () => {
  it("skips a task finished before it was created instead of counting it as 0 days", () => {
    const a = weeklyActivity([
      { created: "2026-11-26", completed: "2026-11-24", assignee: "a" }, // impossible pair
      { created: "2026-11-20", completed: "2026-11-25", assignee: "a" },
    ], "2026-11-26", 2);
    expect(a.medianDays).toBe(5);
  });
});
