import { describe, expect, it } from "vitest";
import { checkAnswers, checkDesign, type Field } from "../lib/fields.ts";
import { formatProblem, instantiateGroup, PATTERNS, reorder } from "../lib/g14-rules.ts";

const q = (id: string, extra: Partial<Field> = {}): Field => ({ id, type: "short", label: `Q ${id}`, help: "", required: false, options: [], ...extra });

describe("answer formats", () => {
  it("each preset accepts a good value and refuses a bad one", () => {
    const cases: [keyof typeof PATTERNS, string, string][] = [
      ["digits", "0123", "12a"], ["letters", "Ana María", "R2D2"], ["alnum", "AB12", "AB 12"], ["phone", "+44 20 7946 0958", "12-34"],
      ["url", "https://example.com/a", "javascript:alert(1)"], ["zip_us", "94103-1234", "9410"], ["postcode_uk", "SW1A 1AA", "12345"],
    ];
    for (const [k, good, bad] of cases) {
      expect(PATTERNS[k].test(good), `${k} ${good}`).toBe(true);
      expect(PATTERNS[k].test(bad), `${k} ${bad}`).toBe(false);
    }
  });
  it("length counts characters, not bytes", () => {
    expect(formatProblem({ minLength: 3, maxLength: 4 }, "😀😀😀")).toBeNull();
    expect(formatProblem({ minLength: 3 }, "ab")).toContain("at least 3");
    expect(formatProblem({ maxLength: 2 }, "abc")).toContain("to 2 characters");
  });
});

describe("design and answers", () => {
  it("keeps valid rules, refuses impossible ones", () => {
    const ok = checkDesign([q("a", { minLength: 2, maxLength: 10, pattern: "digits" }), q("b", { type: "long", maxLength: 500 })]);
    expect("fields" in ok && ok.fields[0]).toMatchObject({ minLength: 2, maxLength: 10, pattern: "digits" });
    expect(checkDesign([q("a", { minLength: 9, maxLength: 3 })])).toMatchObject({ error: expect.stringContaining("shortest length is longer") });
    expect(checkDesign([q("a", { maxLength: 999 })])).toMatchObject({ error: expect.stringContaining("up to 300") });
    expect(checkDesign([q("a", { type: "long", pattern: "digits" })])).toMatchObject({ error: expect.stringContaining("answer formats") });
    expect(checkDesign([q("a", { pattern: "(a+)+$" as never })])).toMatchObject({ error: expect.stringContaining("answer formats") });
  });
  it("the server enforces them on submit (empty optional answers are fine)", () => {
    const fields = [q("zip", { pattern: "zip_us" }), q("bio", { type: "long", minLength: 10 })];
    expect(checkAnswers(fields, { zip: ["ABCDE"], bio: ["short"] })).toEqual({ errors: { zip: "Please enter a ZIP code, like 94103.", bio: "Please write at least 10 characters (now 5)." } });
    expect(checkAnswers(fields, { zip: ["94103"], bio: [] })).toEqual({ answers: { zip: "94103" } });
  });
});

describe("moving and groups", () => {
  it("reorders by drag positions", () => {
    expect(reorder(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorder(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorder(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
  it("a group gets new ids; rules inside follow, rules outside are dropped", () => {
    let n = 0;
    const g = [q("x", { type: "yesno" }), q("y", { showIf: { field: "x", op: "is", value: "Yes" } }), q("z", { showIf: { field: "elsewhere", op: "answered", value: "" } })];
    const r = instantiateGroup(g, () => `new${++n}`);
    expect(r.fields.map((f) => f.id)).toEqual(["new1", "new2", "new3"]);
    expect(r.fields[1]!.showIf).toEqual({ field: "new1", op: "is", value: "Yes" });
    expect(r.fields[2]!.showIf).toBeNull();
    expect(r.droppedRules).toBe(1);
  });
});
