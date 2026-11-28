import { describe, expect, it } from "vitest";
import { checkAnswers, checkDesign, summarize, toCsv, type Field } from "../lib/fields.ts";

const F = (p: Partial<Field> & Pick<Field, "id" | "type">): Field => ({ label: p.id, help: "", required: false, options: [], ...p });
const form: Field[] = [
  F({ id: "name", type: "short", required: true }),
  F({ id: "mail", type: "email" }),
  F({ id: "age", type: "number", min: 18, max: 99 }),
  F({ id: "plan", type: "choice", options: ["Free", "Pro"], required: true }),
  F({ id: "likes", type: "multi", options: ["Speed", "Design", "Price"] }),
  F({ id: "stars", type: "rating" }),
  F({ id: "day", type: "date" }),
  F({ id: "again", type: "yesno" }),
];
const errorsOf = (raw: Record<string, string[]>) => {
  const r = checkAnswers(form, raw);
  return "errors" in r ? r.errors : {};
};

describe("checking answers", () => {
  it("accepts a complete, valid answer and cleans it", () => {
    const r = checkAnswers(form, {
      name: ["  Ana  "], mail: ["Ana@Example.com"], age: ["30"], plan: ["Pro"], likes: ["Price", "Speed", "Price"],
      stars: ["5"], day: ["2026-02-28"], again: ["Yes"],
    });
    expect(r).toEqual({ answers: { name: "Ana", mail: "ana@example.com", age: 30, plan: "Pro", likes: ["Speed", "Price"], stars: 5, day: "2026-02-28", again: "Yes" } });
  });

  it("requires required questions, skips empty optional ones", () => {
    expect(errorsOf({})).toEqual({ name: "This question is required.", plan: "Please choose one." });
    const r = checkAnswers(form, { name: ["Bo"], plan: ["Free"], mail: ["   "] });
    expect(r).toEqual({ answers: { name: "Bo", plan: "Free" } });
  });

  it("refuses values that are not on the form", () => {
    const e = errorsOf({ name: ["x"], plan: ["Enterprise"], likes: ["Speed", "Hacked"], again: ["Maybe"], stars: ["6"] });
    expect(Object.keys(e).sort()).toEqual(["again", "likes", "plan", "stars"]);
  });

  it("checks email, number range and real dates", () => {
    const base = { name: ["x"], plan: ["Free"] };
    expect(errorsOf({ ...base, mail: ["not-an-email"] }).mail).toMatch(/valid email/);
    expect(errorsOf({ ...base, age: ["17"] }).age).toBe("Please enter 18 or more.");
    expect(errorsOf({ ...base, age: ["100"] }).age).toBe("Please enter 99 or less.");
    expect(errorsOf({ ...base, age: ["1e3"] }).age).toBe("Please enter a number.");
    expect(errorsOf({ ...base, day: ["2026-02-30"] }).day).toBe("Please enter a real date.");
    expect(errorsOf({ ...base, day: ["30/01/2026"] }).day).toBe("Please enter a real date.");
  });
});

describe("checking a form design", () => {
  const q = (p: Record<string, unknown>) => ({ id: "a", type: "short", label: "Name", ...p });
  it("needs questions with text and two different options", () => {
    expect(checkDesign([])).toEqual({ error: "Add at least one question." });
    expect(checkDesign([q({ label: "  " })])).toMatchObject({ error: expect.stringMatching(/write the question/) });
    expect(checkDesign([q({ type: "choice", options: ["Only one"] })])).toMatchObject({ error: expect.stringMatching(/two options/) });
    expect(checkDesign([q({ type: "choice", options: ["A", "A", "B"] })])).toMatchObject({ error: expect.stringMatching(/same text/) });
    expect(checkDesign([q({}), q({ label: "Again" })])).toMatchObject({ error: expect.stringMatching(/repeated id/) });
    expect(checkDesign([q({ type: "script" })])).toMatchObject({ error: expect.stringMatching(/unknown/) });
    expect(checkDesign([q({ type: "number", min: 10, max: 1 })])).toMatchObject({ error: expect.stringMatching(/bigger/) });
  });
  it("cleans a valid design", () => {
    const r = checkDesign([q({ type: "multi", label: " Pick ", options: [" A ", "", "B"], required: "yes" })]);
    expect(r).toEqual({ fields: [{ id: "a", type: "multi", label: "Pick", help: "", required: false, options: ["A", "B"] }] });
  });
});

describe("analytics and CSV", () => {
  it("summarizes choices, ratings, numbers and text", () => {
    const s = summarize(form, [
      { plan: "Pro", likes: ["Speed", "Price"], stars: 5, age: 20, name: "A", again: "Yes" },
      { plan: "Free", likes: ["Speed"], stars: 4, age: 40, name: "B", again: "No" },
      { plan: "Pro", stars: 3, name: "C", again: "Yes" },
    ]);
    expect(s.plan).toEqual({ kind: "options", answered: 3, counts: [{ option: "Free", n: 1 }, { option: "Pro", n: 2 }] });
    expect(s.likes).toMatchObject({ answered: 2, counts: [{ option: "Speed", n: 2 }, { option: "Design", n: 0 }, { option: "Price", n: 1 }] });
    expect(s.stars).toEqual({ kind: "rating", answered: 3, average: 4, counts: [0, 0, 1, 1, 1] });
    expect(s.age).toEqual({ kind: "number", answered: 2, average: 30, min: 20, max: 40 });
    expect(s.again).toMatchObject({ counts: [{ option: "Yes", n: 2 }, { option: "No", n: 1 }] });
    expect(s.name).toEqual({ kind: "text", answered: 3, latest: ["A", "B", "C"] });
  });

  it("writes CSV that is safe to open in a spreadsheet", () => {
    const csv = toCsv([F({ id: "n", type: "short", label: 'Name "full"' }), F({ id: "l", type: "multi", label: "Likes", options: ["a", "b"] })], [
      { number: 1, created_at: "2026-11-24T10:05:00Z", answers: { n: "=HYPERLINK(\"x\")", l: ["a", "b"] } },
      { number: 2, created_at: "2026-11-24T11:00:00Z", answers: { n: "Line\nbreak, comma" } },
    ]);
    const lines = csv.replace("﻿", "").split("\r\n");
    expect(lines[0]).toBe('"#","Submitted at (UTC)","Name ""full""","Likes"');
    expect(lines[1]).toBe('"1","2026-11-24 10:05","\'=HYPERLINK(""x"")","a, b"');
    expect(csv).toContain('"Line\nbreak, comma"');
  });
});
