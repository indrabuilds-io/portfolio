import { describe, expect, it } from "vitest";
import { barPosition, monthGrid, parseMonth, shiftMonth, sortTasks, timelineWindow } from "../lib/views.ts";

describe("calendar", () => {
  it("builds Monday-first weeks covering the month", () => {
    const g = monthGrid("2026-11"); // 1 Nov 2026 is a Sunday
    expect(g[0]![0]!.date).toBe("2026-10-26");
    expect(g[0]![6]).toEqual({ date: "2026-11-01", inMonth: true });
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g.flat().filter((d) => d.inMonth)).toHaveLength(30);
    expect(g.at(-1)!.at(-1)!.date).toBe("2026-12-06");
  });

  it("handles February in a leap year and month shifts across years", () => {
    expect(monthGrid("2028-02").flat().filter((d) => d.inMonth)).toHaveLength(29);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("falls back to this month on bad input", () => {
    expect(parseMonth("2026-13", "2026-11-24")).toBe("2026-11");
    expect(parseMonth("x", "2026-11-24")).toBe("2026-11");
    expect(parseMonth("2027-02", "2026-11-24")).toBe("2027-02");
  });
});

describe("timeline", () => {
  it("covers all spans and today, with padding and a minimum width", () => {
    const w = timelineWindow([{ start: "2026-11-01", end: "2026-12-20" }], "2026-11-24");
    expect(w.from).toBe("2026-10-30");
    expect(w.to).toBe("2026-12-22");
    const small = timelineWindow([], "2026-11-24", 28);
    expect(small.days).toBe(28);
  });

  it("places bars as percentages and never gives a negative width", () => {
    const win = { from: "2026-11-01", days: 10 };
    expect(barPosition({ start: "2026-11-01", end: "2026-11-05" }, win)).toEqual({ left: 0, width: 50 });
    expect(barPosition({ start: "2026-11-06", end: "2026-11-02" }, win)).toEqual({ left: 50, width: 10 });
  });
});

describe("list sorting", () => {
  const t = (title: string, due: string | null, priority: "low" | "medium" | "high", who: string | null) =>
    ({ title, due_date: due, priority, assignee_name: who });
  const tasks = [t("b", null, "low", null), t("a", "2026-12-01", "high", "Mei"), t("c", "2026-11-30", "medium", "Alex")];
  it("sorts by due date, priority and assignee with blanks last", () => {
    expect(sortTasks(tasks, "due").map((x) => x.title)).toEqual(["c", "a", "b"]);
    expect(sortTasks(tasks, "priority").map((x) => x.title)).toEqual(["a", "c", "b"]);
    expect(sortTasks(tasks, "assignee").map((x) => x.title)).toEqual(["c", "a", "b"]);
    expect(sortTasks(tasks, "title").map((x) => x.title)).toEqual(["a", "b", "c"]);
  });
});
