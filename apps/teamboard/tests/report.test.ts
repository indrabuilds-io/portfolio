import { describe, expect, it } from "vitest";
import { builtInProjectSummary, deadlineRisks, draftTasks, parseDue, projectHealth, weeklyProgress, type RTask } from "../lib/report-rules.ts";

const today = "2026-11-24"; // Tuesday
const t = (id: string, o: Partial<RTask> = {}): RTask => ({
  id, title: id, done: false, started: false, due_date: null, priority: "medium", assignee_id: "a", assignee_name: "Ann",
  checks_total: 0, checks_done: 0, created_at: "2026-11-14", completed_at: null, ...o,
});

describe("deadline risk", () => {
  it("flags late, blocked, unassigned and not-started work with reasons", () => {
    const r = deadlineRisks([
      t("late", { due_date: "2026-11-22" }),
      t("blocked", { due_date: "2026-11-28", started: true }),
      t("blocker", { due_date: "2026-12-20" }),
      t("nobody", { due_date: "2026-11-27", assignee_id: null, started: true }),
      t("cold", { due_date: "2026-11-25" }),
      t("fine", { due_date: "2026-11-27", started: true }),
      t("far", { due_date: "2026-12-30" }),
    ], [{ task_id: "blocked", blocked_by_id: "blocker" }], today);
    const by = Object.fromEntries(r.map((x) => [x.task.id, x]));
    expect(by.late!.reasons).toContain("2 days late");
    expect(by.blocked!.reasons).toContain("Blocked by unfinished work");
    expect(by.nobody!.reasons).toContain("Nobody is assigned");
    expect(by.cold!.reasons).toContain("Not started, due in 1 day");
    expect(by.fine).toBeUndefined();
    expect(by.far).toBeUndefined();
    expect(r[0]!.level).toBe("high");
  });

  it("notices a checklist that is behind the calendar", () => {
    const r = deadlineRisks([t("c", { due_date: "2026-11-26", started: true, checks_total: 4, checks_done: 0, created_at: "2026-11-10" })], [], today);
    expect(r[0]!.reasons[0]).toBe("Checklist 0/4 with 2 days left");
  });
});

describe("health", () => {
  it("scores and explains", () => {
    const tasks = [t("a", { due_date: "2026-11-20" }), t("b", { done: true, completed_at: "2026-11-23" })];
    const h = projectHealth(tasks, deadlineRisks(tasks, [], today), [{ state: "late" }], 1, today);
    expect(h.score).toBe(100 - 8 - 5 - 10);
    expect(h.state).toBe("healthy");
    expect(h.factors.map((f) => f.label)).toEqual(["1 late task", "1 blocked task", "1 milestone late"]);
    // Work finished long ago does not count as recent progress.
    const old = projectHealth([t("x"), t("y", { done: true, completed_at: "2026-10-01" })], [], [], 0, today);
    expect(old.factors.map((f) => f.label)).toEqual(["Nothing finished in the last 7 days"]);
    const stalled = projectHealth([t("x")], [], [], 0, today);
    expect(stalled.factors[0]!.label).toBe("Nothing finished in the last 7 days");
  });

  it("counts weekly progress and writes a factual summary", () => {
    const tasks = [t("a", { done: true, completed_at: "2026-11-23", created_at: "2026-11-20" }), t("b", { due_date: "2026-11-20" })];
    expect(builtInProjectSummary({ name: "S" }, [...tasks, t("z", { done: true, completed_at: "2026-09-01" })], projectHealth(tasks, [], [], 0, today), [], today))
      .toContain("2 of 3 tasks finished, 1 in the last 7 days");
    const w = weeklyProgress(tasks, today, 2);
    expect(w.at(-1)).toMatchObject({ done: 1, created: 1 });
    const h = projectHealth(tasks, deadlineRisks(tasks, [], today), [], 0, today);
    expect(builtInProjectSummary({ name: "Site" }, tasks, h, deadlineRisks(tasks, [], today), today))
      .toBe("Site is 50% done: 1 of 2 tasks finished, 1 in the last 7 days. Watch out for 1 late task. Most urgent: “b” (4 days late).");
  });
});

describe("drafting tasks from a sentence", () => {
  const people = [{ id: "m", name: "Mei Chen" }, { id: "d", name: "Diego Ramos" }];
  it("reads due phrases", () => {
    expect(parseDue("send it by Friday", today)?.date).toBe("2026-11-27");
    expect(parseDue("tomorrow", today)?.date).toBe("2026-11-25");
    expect(parseDue("in 2 weeks", today)?.date).toBe("2026-12-08");
    expect(parseDue("next tuesday", today)?.date).toBe("2026-12-01");
    expect(parseDue("end of month", today)?.date).toBe("2026-11-30");
    expect(parseDue("nothing here", today)).toBeNull();
  });

  it("splits a sentence into tasks with dates, people and priority", () => {
    const d = draftTasks("Book the venue by Friday, send invitations for Mei next week and urgent: order the catering tomorrow", people, today);
    expect(d).toEqual([
      { title: "Book the venue", due_date: "2026-11-27", priority: "medium", assignee: null },
      { title: "Send invitations", due_date: "2026-12-01", priority: "medium", assignee: "m" },
      { title: "Order the catering", due_date: "2026-11-25", priority: "high", assignee: null },
    ]);
  });

  it("applies a shared deadline at the end", () => {
    const d = draftTasks("Write the press release, update the website and email partners, all by Friday", people, today);
    expect(d.map((x) => x.title)).toEqual(["Write the press release", "Update the website", "Email partners"]);
    expect(d.every((x) => x.due_date === "2026-11-27")).toBe(true);
  });
});
