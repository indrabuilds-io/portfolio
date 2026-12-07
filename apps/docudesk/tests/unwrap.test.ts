import { describe, expect, it } from "vitest";
import { unwrapLines } from "../lib/unwrap.ts";

// Text as a PDF gives it back: a heading line, then a paragraph wrapped mid-sentence.
const pdf = `Paid time off
Every full-time employee receives 24 days of paid vacation per calendar year, plus
local public holidays. Unused vacation days can be carried over up to a maximum of 5
days into the next year. Please request vacation at least two weeks in advance via the
HR portal.
Parental leave
Primary caregivers receive 20 weeks of fully paid parental leave.`;

describe("unwrapLines", () => {
  const out = unwrapLines(pdf);

  it("joins a sentence the PDF wrapped before a small letter", () => {
    expect(out).toContain("per calendar year, plus local public holidays.");
  });

  it("joins a long line that has no ending mark, even before a capital or a number", () => {
    expect(out).toContain("maximum of 5 days into the next year.");
    expect(out).toContain("in advance via the HR portal.");
  });

  it("keeps short heading lines apart from the text around them", () => {
    expect(out.split("\n")).toContain("Paid time off");
    expect(out.split("\n")).toContain("Parental leave");
  });

  it("keeps list items and blank lines apart", () => {
    expect(unwrapLines("Steps to follow before the first customer call this week\n- Agree on goals\n- Book the kickoff")).toBe(
      "Steps to follow before the first customer call this week\n- Agree on goals\n- Book the kickoff",
    );
    expect(unwrapLines("one\n\ntwo")).toBe("one\n\ntwo");
  });
});
