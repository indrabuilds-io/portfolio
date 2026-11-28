// AI evaluation: recorded Claude-style outputs (good and bad) run through the guards that decide what users see.
import { describe, expect, it } from "vitest";
import { checkAiFacts, citesSources } from "../lib/insight-rules.ts";

const pages = ["Service agreement between Northwind Studio and Peak Fitness.", "The fee is 85,000 USD, payable by 14 February 2026.\nNotice period: 30 days."];

describe("DocuDesk AI guards (recorded outputs)", () => {
  it("keeps real facts verified, flags invented ones, fixes bad page numbers", () => {
    const recorded = [
      { label: "Fee", value: "85000 USD", page: 2 },          // real (commas/spaces ignored)
      { label: "Deadline", value: "14 February 2026", page: 1 }, // real, wrong page → still found in the document
      { label: "Penalty", value: "5% per month", page: 2 },     // invented
      { label: "Notice", value: "30 days", page: 9 },           // real, impossible page → clamped to 1
    ];
    const out = checkAiFacts(recorded, pages);
    expect(out.map((f) => f.verified)).toEqual([true, true, false, true]);
    expect(out[3]!.page).toBe(1);
  });
  it("caps the number and length of facts", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ label: "x".repeat(100), value: `v${i}`, page: 1 }));
    const out = checkAiFacts(many, pages);
    expect(out).toHaveLength(10);
    expect(out[0]!.label).toHaveLength(60);
  });
  it("an answer counts as sourced only if it cites a retrieved passage", () => {
    expect(citesSources("The fee is 85,000 USD [2].", [1, 2])).toBe(true);
    expect(citesSources("The fee is 85,000 USD.", [1, 2])).toBe(false);          // no citation
    expect(citesSources("The fee is 85,000 USD [7].", [1, 2])).toBe(false);      // cites a passage that was never sent
  });
});
