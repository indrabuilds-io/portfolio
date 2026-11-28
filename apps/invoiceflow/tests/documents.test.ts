import { describe, expect, it } from "vitest";
import { addMonths, creditCheck, creditStatus, estimateStatus, runsDue, suggestCategory } from "../lib/documents.ts";

const today = "2026-11-24";

describe("estimates", () => {
  const e = { base: "sent" as const, accepted: false, declined: false, converted: false, valid_until: "2026-12-10" };
  it("moves from sent to accepted, declined, converted or expired", () => {
    expect(estimateStatus(e, today)).toBe("sent");
    expect(estimateStatus({ ...e, accepted: true }, today)).toBe("accepted");
    expect(estimateStatus({ ...e, declined: true }, today)).toBe("declined");
    expect(estimateStatus({ ...e, accepted: true, converted: true }, today)).toBe("converted");
    expect(estimateStatus({ ...e, valid_until: "2026-11-01" }, today)).toBe("expired");
    expect(estimateStatus({ ...e, valid_until: "2026-11-01", accepted: true }, today)).toBe("accepted"); // a decision outlives the date
    expect(estimateStatus({ ...e, base: "draft" }, today)).toBe("draft");
  });
});

describe("credit notes", () => {
  it("can take off only what is still owed", () => {
    expect(creditCheck(10000, { total: 50000, paid: 30000, credited: 5000 })).toEqual({ ok: true });
    expect(creditCheck(16000, { total: 50000, paid: 30000, credited: 5000 })).toMatchObject({ error: expect.stringContaining("150.00 still owed") });
    expect(creditCheck(0, { total: 50000, paid: 0, credited: 0 })).toMatchObject({ error: expect.stringContaining("more than zero") });
    expect(creditStatus("sent")).toBe("issued");
  });
});

describe("recurring schedules", () => {
  it("adds months and keeps the day at month ends", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-02-28", 1, 31)).toBe("2026-03-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  });
  it("creates what is due, at most three, and moves the next date past today", () => {
    expect(runsDue({ next_on: "2026-11-24", every: 1, anchor_day: 24 }, today)).toEqual({ dates: ["2026-11-24"], next: "2026-12-24" });
    expect(runsDue({ next_on: "2026-12-01", every: 1, anchor_day: 1 }, today)).toEqual({ dates: [], next: "2026-12-01" });
    const long = runsDue({ next_on: "2026-01-10", every: 1, anchor_day: 10 }, today);
    expect(long.dates).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
    expect(long.next).toBe("2026-12-10");
  });
});

describe("expense category suggestions", () => {
  const cats = ["Software", "Rent", "Travel", "Meals", "Equipment", "Training", "Professional fees", "Other"];
  const history = [{ vendor: "Figma", category: "Software" }, { vendor: "figma ", category: "Software" }, { vendor: "Corner Shop", category: "Meals" }];
  it("learns from how the vendor was filed before", () => {
    expect(suggestCategory("FIGMA", history, cats)).toEqual({ category: "Software", why: "You filed FIGMA under Software 2 times before" });
    expect(suggestCategory("Corner Shop", history, cats)).toMatchObject({ category: "Meals", why: expect.stringContaining("once") });
  });
  it("falls back to words in the name, or nothing", () => {
    expect(suggestCategory("Uber trip", history, cats)).toEqual({ category: "Travel", why: "Looks like travel from the name" });
    expect(suggestCategory("Smith & Co accountants", [], cats)?.category).toBe("Professional fees");
    expect(suggestCategory("Cheap flights", [], cats)?.category).toBe("Travel");
    expect(suggestCategory("Zed Ltd", history, cats)).toBeNull();
  });
});
