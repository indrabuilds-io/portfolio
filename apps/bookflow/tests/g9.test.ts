import { describe, expect, it } from "vitest";
import { fullIntervals, nearestSlots, parseOptions, questionsFor, rebookDue, resourcesFree, validateAnswers, type Question } from "../lib/g9-rules.ts";

const t = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 1, h, m));

describe("questions", () => {
  const qs: Question[] = [
    { id: "a", label: "Allergies?", kind: "text", options: [], required: true, service_id: null },
    { id: "b", label: "Hair length", kind: "choice", options: ["Short", "Long"], required: false, service_id: "s1" },
    { id: "c", label: "First visit?", kind: "yes_no", options: [], required: false, service_id: null },
  ];
  it("options and per-service filtering", () => {
    expect(parseOptions("Red, Blue ,, red\nGreen")).toEqual(["Red", "Blue", "Green"]);
    expect(questionsFor(qs, "s2").map((q) => q.id)).toEqual(["a", "c"]);
    expect(questionsFor(qs, "s1").map((q) => q.id)).toEqual(["a", "b", "c"]);
  });
  it("validates required, choice and yes/no; skips empty optional answers", () => {
    expect(validateAnswers(qs, {})).toEqual({ error: "Please answer: Allergies?" });
    expect(validateAnswers(qs, { a: "None", b: "Medium" })).toEqual({ error: "Please pick one of the options for: Hair length" });
    expect(validateAnswers(qs, { a: "None", c: "maybe" })).toMatchObject({ error: expect.stringMatching(/yes or no/) });
    expect(validateAnswers(qs, { a: " None ", b: "Long", c: "Yes", zzz: "x" })).toEqual({
      answers: [{ q: "a", label: "Allergies?", a: "None" }, { q: "b", label: "Hair length", a: "Long" }, { q: "c", label: "First visit?", a: "Yes" }],
    });
  });
});

describe("resources", () => {
  const room = "r1";
  const bs = [
    { start: t(9), end: t(10), resource_ids: [room] },
    { start: t(9, 30), end: t(11), resource_ids: [room] },
    { start: t(9), end: t(10), resource_ids: ["other"] },
  ];
  it("full only where quantity is reached", () => {
    expect(fullIntervals(bs, room, 1)).toEqual([{ start: t(9), end: t(11) }]);
    expect(fullIntervals(bs, room, 2)).toEqual([{ start: t(9, 30), end: t(10) }]);
    expect(fullIntervals(bs, room, 3)).toEqual([]);
  });
  it("a group session uses the room once", () => {
    const g = [{ start: t(9), end: t(10), resource_ids: [room], groupKey: "yoga@9" }, { start: t(9), end: t(10), resource_ids: [room], groupKey: "yoga@9" }];
    expect(fullIntervals(g, room, 2)).toEqual([]);
  });
  it("resourcesFree checks every need", () => {
    expect(resourcesFree(t(10), t(11), [{ id: room, quantity: 2 }], bs)).toBe(true);
    expect(resourcesFree(t(9, 30), t(10, 30), [{ id: room, quantity: 2 }], bs)).toBe(false);
    expect(resourcesFree(t(9, 30), t(10, 30), [], bs)).toBe(true);
  });
});

describe("suggestions", () => {
  it("soonest, or nearest with the same time of day first", () => {
    const s = ["2026-12-02T10:00:00.000Z", "2026-12-01T15:00:00.000Z", "2026-12-03T10:00:00.000Z", "2026-12-01T09:00:00.000Z"];
    expect(nearestSlots(s, 2)).toEqual(["2026-12-01T09:00:00.000Z", "2026-12-01T15:00:00.000Z"]);
    expect(nearestSlots(s, 2, Date.parse("2026-12-01T10:00:00.000Z"))).toEqual(["2026-12-02T10:00:00.000Z", "2026-12-01T09:00:00.000Z"]); // next day same time ≈ 1 h off today
  });
  it("rebook due after the usual gap; not with an upcoming booking or one visit", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const v = (email: string, d: string, svc = "cut") => ({ email, name: email, service_id: svc, service_name: "Cut", start: new Date(`${d}T10:00:00Z`) });
    const visits = [v("a@x", "2026-09-01"), v("a@x", "2026-09-29"), v("a@x", "2026-10-27"), v("b@x", "2026-11-20"), v("c@x", "2026-10-01"), v("c@x", "2026-10-29")];
    const r = rebookDue(visits, new Set(["c@x|cut"]), now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ email: "a@x", everyDays: 28, dueDays: 7 });
  });
});

import { resourceBusy } from "../lib/g9-rules.ts";
describe("resource busy for a group service", () => {
  it("own group session can be joined at its start but blocks other starts", () => {
    const yoga = { start: t(9), end: t(10), resource_ids: ["room"], service_id: "yoga" };
    const busy = resourceBusy([yoga], [{ id: "room", quantity: 1 }], "yoga", true);
    expect(busy).toEqual([{ start: t(9), end: t(10), openStart: t(9).getTime() }]);
    expect(resourceBusy([yoga], [{ id: "room", quantity: 1 }], "massage", false)).toEqual([{ start: t(9), end: t(10) }]);
  });
});
