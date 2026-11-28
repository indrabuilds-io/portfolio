import { describe, expect, it } from "vitest";
import { applyRecipe, describe as say, isStep, passes } from "../lib/clean.ts";
import { fitRecipe, recipeColumns } from "../lib/quality.ts";
import { previewStep } from "../lib/preview.ts";
import { nameMatch, parseTargets, partsFor, readMappingForm, schemaDiff, suggestMapping } from "../lib/g11-rules.ts";

const t = {
  headers: ["E-mail", "Full Name", "Phone", "Notes"],
  rows: [["a@x.io", "Ann", "1", "vip"], ["b@x.io", "Bob", "", ""], ["c@x.io", "Cy", "3", "late payer"]],
};

describe("map step", () => {
  it("keeps, renames, reorders and adds empty columns", () => {
    const r = applyRecipe(t, [{ op: "map", cols: [{ from: "Full Name", to: "Name" }, { from: "E-mail", to: "Email" }, { from: null, to: "Company" }] }]);
    expect(r.table.headers).toEqual(["Name", "Email", "Company"]);
    expect(r.table.rows[0]).toEqual(["Ann", "a@x.io", ""]);
    expect(say(r.log[0]!.step)).toBe("Map columns: 3 kept in order, 2 renamed, 1 added empty");
  });
  it("moves checks to the new name and errors on a missing column", () => {
    const r = applyRecipe(t, [{ op: "rule", col: "Phone", rule: "required" }, { op: "map", cols: [{ from: "Phone", to: "Mobile" }] }]);
    expect(r.invalid.get(1)?.get(0)).toBe("Required");
    const bad = applyRecipe(t, [{ op: "map", cols: [{ from: "Fax", to: "Fax" }] }]);
    expect(bad.log[0]!.error).toContain("Fax");
  });
  it("is validated: unique names, no hidden names, at most 60", () => {
    expect(isStep({ op: "map", cols: [{ from: "A", to: "X" }, { from: "B", to: "x" }] })).toBe(false);
    expect(isStep({ op: "map", cols: [{ from: "A", to: "\u0000row" }] })).toBe(false);
    expect(isStep({ op: "map", cols: [] })).toBe(false);
    expect(isStep({ op: "map", cols: [{ from: null, to: "New" }] })).toBe(true);
  });
  it("previews without losing track of rows", () => {
    const p = previewStep(t, [], { op: "map", cols: [{ from: "Phone", to: "Phone" }, { from: "E-mail", to: "Email" }] });
    expect(p.error).toBeNull();
    expect(p.columns.removed).toEqual(expect.arrayContaining(["Full Name", "Notes", "E-mail"]));
    expect(p.rowsAfter).toBe(3);
  });
  it("works inside saved recipes: needs its sources, makes its outputs", () => {
    const steps = [{ op: "map" as const, cols: [{ from: "E-mail", to: "Email" }] }, { op: "case" as const, col: "Email", mode: "lower" as const }];
    expect(recipeColumns(steps)).toEqual(["E-mail"]);
    expect(fitRecipe(steps, ["e-mail", "x"]).steps).toHaveLength(2); // capitals differ only → adapted
    expect(fitRecipe(steps, ["Mail"]).skipped).toHaveLength(2);
  });
});

describe("filter step and view filter", () => {
  it("keeps matching rows, ignoring capitals and spaces", () => {
    const r = applyRecipe(t, [{ op: "filter", col: "Notes", test: "contains", value: " LATE " }]);
    expect(r.table.rows.map((x) => x[1])).toEqual(["Cy"]);
    expect(applyRecipe(t, [{ op: "filter", col: "Phone", test: "empty", value: "" }]).table.rows).toHaveLength(1);
    expect(passes("Ann", "equals", "ann")).toBe(true);
    expect(passes("Ann", "not_contains", "n")).toBe(false);
    expect(say({ op: "filter", col: "Phone", test: "not_empty", value: "" })).toBe("Keep rows where “Phone” is not empty");
    expect(isStep({ op: "filter", col: "A", test: "regex", value: "" })).toBe(false);
  });
});

describe("mapping suggestions", () => {
  it("matches same names, synonyms and near spellings, each source once", () => {
    expect(nameMatch("Email", "E-mail")).toBe(3);
    expect(nameMatch("Phone", "Mobile")).toBe(2);
    expect(nameMatch("Company", "Compnay")).toBe(1);
    expect(nameMatch("City", "Notes")).toBe(0);
    expect(suggestMapping(["Email", "Name", "Mobile", "City"], t.headers)).toEqual(["E-mail", "Full Name", "Phone", null]);
    expect(suggestMapping(["Email", "Mail"], ["Email"])).toEqual(["Email", null]);
  });
  it("reads targets and the mapping form", () => {
    expect(parseTargets("Email, Name;\nemail\n Phone ")).toEqual(["Email", "Name", "Phone"]);
    const ok = readMappingForm({ out_0: "Email", from_0: "E-mail", pos_0: "2", out_1: "Name", from_1: "Full Name", pos_1: "1", out_2: "Notes", from_2: "__skip", pos_2: "3", out_3: "Company", from_3: "__empty", pos_3: "4" }, t.headers);
    expect(ok).toEqual({ cols: [{ from: "Full Name", to: "Name" }, { from: "E-mail", to: "Email" }, { from: null, to: "Company" }] });
    expect(readMappingForm({ out_0: "A", from_0: "E-mail", out_1: "a", from_1: "Phone" }, t.headers)).toMatchObject({ error: expect.stringContaining("Two columns") });
    expect(readMappingForm({ out_0: "A", from_0: "Hack" }, t.headers)).toMatchObject({ error: expect.stringContaining("not in this file") });
  });
});

describe("schema change between two uploads", () => {
  it("finds removed, renamed, type-changed and added columns", () => {
    const older = { headers: ["Email", "Phone", "Amount", "Notes"], rows: [["a@x.io", "1", "10", "x"], ["b@x.io", "2", "20", "y"]] };
    const newer = { headers: ["Mobile", "Email", "Amount", "Region"], rows: [["1", "a@x.io", "ten", "EU"], ["2", "b@x.io", "n/a", "US"], ["3", "c@x.io", "x", "EU"]] };
    const d = schemaDiff(older, newer);
    expect(d.changes.map((c) => c.kind)).toEqual(["removed", "renamed", "type", "added", "same"]);
    expect(d.changes[1]).toMatchObject({ was: "Phone", now: "Mobile" });
    expect(d.changes[2]).toMatchObject({ name: "Amount", was: "number", now: "text" });
    expect(d.reordered).toBe(false);
    expect(d.rows).toEqual({ was: 2, now: 3 });
    expect(d.summary).toContain("1 removed, 1 probably renamed, 1 changed type, 1 added");
  });
  it("says so when nothing breaks", () => {
    const d = schemaDiff(t, { headers: ["Phone", "E-mail", "Full Name", "Notes"], rows: [] });
    expect(d.reordered).toBe(true);
    expect(d.summary).toContain("Same columns (in a different order)");
  });
});

it("splits uploads into 1 MB parts", () => {
  expect(partsFor(0)).toBe(1);
  expect(partsFor(1024 * 1024)).toBe(1);
  expect(partsFor(5 * 1024 * 1024 + 1)).toBe(6);
});
