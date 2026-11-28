import { describe, expect, it } from "vitest";
import { previewStep, summary } from "../lib/preview.ts";
import { adaptRecipe, compareSchema, fitRecipe, interpret, parseInstruction, quality } from "../lib/quality.ts";

const t = {
  headers: ["Name", "Email", "City"],
  rows: [["  ana lee ", "ana@x.com", "paris"], ["Bo Chan", "bad-email", "Lyon"], ["Bo Chan", "bad-email", "Lyon"], ["", "", ""]],
};

describe("safe cleaning preview", () => {
  it("shows changed cells with before and after, without touching the data", () => {
    const p = previewStep(t, [], { op: "case", col: "City", mode: "title" });
    expect(p).toMatchObject({ changedCells: 1, changedRows: 1, removedRows: 0, error: null });
    expect(p.samples).toEqual([{ row: 1, col: "City", before: "paris", after: "Paris" }]);
    expect(t.rows[0]![2]).toBe("paris"); // original untouched
    expect(summary(p)).toBe("This step changes 1 cell in 1 row.");
  });

  it("shows which rows would be removed", () => {
    const p = previewStep(t, [], { op: "dedupe", cols: null });
    expect(p.removedRows).toBe(1);
    expect(p.removedSamples).toEqual([{ row: 3, values: ["Bo Chan", "bad-email", "Lyon"] }]);
  });

  it("respects the checks already in the recipe", () => {
    const p = previewStep(t, [{ op: "rule", col: "Email", rule: "email" }], { op: "drop_invalid" });
    expect(p.removedRows).toBe(2);
    expect(summary(p)).toBe("This step removes 2 rows.");
  });

  it("reports renames, removed columns and errors", () => {
    expect(previewStep(t, [], { op: "rename", col: "City", to: "Town" }).columns.renamed).toEqual([["City", "Town"]]);
    expect(previewStep(t, [], { op: "drop_col", col: "City" }).columns.removed).toEqual(["City"]);
    expect(summary(previewStep(t, [], { op: "rename", col: "City", to: "Name" }))).toBe("This step cannot run: A column called “Name” already exists.");
  });
});

describe("quality score", () => {
  it("scores completeness, validity, uniqueness and tidiness", () => {
    const q = quality(t);
    expect(q.completeness).toBe(75); // 9 of 12 cells filled
    expect(q.uniqueness).toBe(75); // one duplicate of 4 rows
    expect(q.tidiness).toBe(89); // 1 of 9 filled cells has stray spaces
    expect(q.score).toBeLessThan(100);
    expect(quality({ headers: ["A"], rows: [["x"], ["y"]] }).score).toBe(100);
  });
});

describe("column meaning", () => {
  it("guesses from names and values", () => {
    const i = interpret({ headers: ["Email", "Joined", "Amount", "Notes"], rows: [["a@b.co", "2026-01-02", "12.50", "hi"], ["c@d.co", "2026-02-03", "8", "ok"]] });
    expect(i.map((x) => [x.meaning, x.confidence])).toEqual([["Email address", "sure"], ["Date", "sure"], ["Money amount", "sure"], ["Free text", "guess"]]);
  });
});

describe("saved recipes on another dataset", () => {
  const steps = [{ op: "trim", col: null }, { op: "case", col: "name", mode: "title" }, { op: "rename", col: "Phone", to: "Mobile" }, { op: "rule", col: "Mobile", rule: "required" }] as const;
  it("compares the columns a recipe needs with the dataset's columns", () => {
    const c = compareSchema([...steps], ["Name", "Email"]);
    expect(c.matched).toEqual([]);
    expect(c.missing).toEqual([{ column: "name", similar: "Name" }, { column: "Phone", similar: null }]);
    expect(c.unused).toEqual(["Name", "Email"]);
  });
  it("leaves out steps whose column is missing, and follows renames", () => {
    const f = fitRecipe([...steps], ["Name", "Phone"]);
    expect(f.steps.map((s) => s.op)).toEqual(["trim", "case", "rename", "rule"]);
    const g = fitRecipe([...steps], ["Name"]);
    expect(g.steps.map((s) => s.op)).toEqual(["trim", "case"]);
    expect(g.skipped.map((s) => s.op)).toEqual(["rename", "rule"]);
  });
  it("adapts column names that differ only in capitals", () => {
    expect(adaptRecipe([...steps], ["Name"])[1]).toEqual({ op: "case", col: "Name", mode: "title" });
  });
});

describe("plain English → step", () => {
  const h = ["Name", "Email", "Joined", "Phone", "City", "Notes", "Amount"];
  it("understands common instructions", () => {
    expect(parseInstruction("title case name", h)).toEqual({ op: "case", col: "Name", mode: "title" });
    expect(parseInstruction("make city uppercase", h)).toEqual({ op: "case", col: "City", mode: "upper" });
    expect(parseInstruction("dates in Joined are month first", h)).toEqual({ op: "date", col: "Joined", order: "mdy" });
    expect(parseInstruction("rename Phone to Mobile", h)).toEqual({ op: "rename", col: "Phone", to: "Mobile" });
    expect(parseInstruction("replace N/A with nothing in City", h)).toEqual({ op: "replace", col: "City", find: "N/A", replace: "" });
    expect(parseInstruction("remove duplicates by email", h)).toEqual({ op: "dedupe", cols: ["Email"] });
    expect(parseInstruction("remove column Notes.", h)).toEqual({ op: "drop_col", col: "Notes" });
    expect(parseInstruction("check email is valid email", h)).toEqual({ op: "rule", col: "Email", rule: "email" });
    expect(parseInstruction("numbers in Amount use comma decimals", h)).toEqual({ op: "number", col: "Amount", decimal: "comma" });
    expect(parseInstruction("fill empty City with Unknown", h)).toEqual({ op: "fill", col: "City", value: "Unknown" });
  });
  it("says clearly when it does not understand or the column is missing", () => {
    expect(parseInstruction("make it nice", h)).toMatchObject({ error: expect.stringContaining("did not understand") });
    expect(parseInstruction("title case Surname", h)).toMatchObject({ error: expect.stringContaining("no column called “Surname”") });
  });
});
