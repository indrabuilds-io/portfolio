import { describe, expect, it } from "vitest";
import { findMentions, mentionParts, nextDue, toTemplate } from "../lib/collab-rules.ts";

describe("repeating tasks", () => {
  const today = "2026-11-24"; // a Tuesday
  it("steps by the rule from the old due date", () => {
    expect(nextDue("2026-11-25", "daily", today)).toBe("2026-11-26");
    expect(nextDue("2026-11-25", "weekly", today)).toBe("2026-12-02");
    expect(nextDue(null, "daily", today)).toBe("2026-11-25");
    expect(nextDue("2026-11-25", "none", today)).toBeNull();
  });
  it("skips weekends for weekdays", () => {
    expect(nextDue("2026-11-27", "weekdays", today)).toBe("2026-11-30"); // Friday → Monday
  });
  it("keeps the day of month and clamps short months", () => {
    expect(nextDue("2027-01-31", "monthly", today)).toBe("2027-02-28");
    expect(nextDue("2028-01-31", "monthly", today)).toBe("2028-02-29");
    expect(nextDue("2026-12-15", "monthly", today)).toBe("2027-01-15");
  });
  it("never creates a copy that is already late", () => {
    expect(nextDue("2026-11-01", "weekly", today)).toBe("2026-11-29");
    expect(nextDue("2026-10-31", "monthly", today)).toBe("2026-11-30");
  });
});

describe("mentions", () => {
  const people = [{ id: "1", name: "Mei Chen" }, { id: "2", name: "Diego Ramos" }, { id: "3", name: "Alex Morgan" }];
  it("finds first names and full names, any case", () => {
    expect(findMentions("Thanks @mei, and @Diego Ramos please check", people).sort()).toEqual(["1", "2"]);
    expect(findMentions("ping @ALEX", people)).toEqual(["3"]);
  });
  it("ignores emails and partial words", () => {
    expect(findMentions("mail alex@meichen.com or @meix", people)).toEqual([]);
  });
  it("splits text for highlighting", () => {
    expect(mentionParts("Hi @Mei Chen!", people)).toEqual([{ text: "Hi ", mention: false }, { text: "@Mei Chen", mention: true }, { text: "!", mention: false }]);
  });
});

describe("templates", () => {
  it("turns a project into a template with relative due dates and every task reopened", () => {
    const t = toTemplate(
      { name: "P", description: "", color: "#000000" },
      [{ id: "a", name: "To do", is_done: false }, { id: "b", name: "Done", is_done: true }],
      [
        { title: "x", column_id: "b", due_date: "2026-11-27", priority: "high", labels: ["dev"], checks: ["one"] },
        { title: "y", column_id: "a", due_date: "2026-11-01", priority: "low", labels: [], checks: [] },
      ],
      "2026-11-24",
    );
    expect(t.columns).toEqual([["To do", false], ["Done", true]]);
    expect(t.tasks).toEqual([["x", 0, 3, "high", ["dev"], ["one"]], ["y", 0, 0, "low", [], []]]);
  });
});
