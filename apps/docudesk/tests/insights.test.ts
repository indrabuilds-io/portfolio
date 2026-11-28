import { describe, expect, it } from "vitest";
import { appearsIn, builtInCategory, builtInFacts, builtInSummary, sentences } from "../lib/insight-rules.ts";

const travel = `# Booking travel
Book flights and hotels at least 14 days in advance. Economy class is standard for flights shorter than 6 hours.

# Hotel limits
Hotel costs are limited to 220 USD per night in major cities and 160 USD per night elsewhere.

# Submitting expenses
Submit expenses with receipts within 30 days. Expenses above 500 USD need written approval from your manager.`;

describe("built-in summary", () => {
  it("skips headings and keeps sentences in their original order", () => {
    expect(sentences(travel)[0]).toBe("Book flights and hotels at least 14 days in advance.");
    const s = builtInSummary(travel, 2);
    expect(s).not.toContain("#");
    const parts = s.split(/(?<=\.)\s/);
    expect(parts).toHaveLength(2);
    expect(travel.indexOf(parts[0]!)).toBeLessThan(travel.indexOf(parts[1]!));
  });
  it("rejoins sentences that a PDF broke across lines", () => {
    const pdfText = "Remote employees receive a one-time home office budget of 600 USD and an\ninternet allowance of 40 USD per month. Every full-time employee receives 24 days\nof paid vacation.";
    expect(sentences(pdfText)).toEqual([
      "Remote employees receive a one-time home office budget of 600 USD and an internet allowance of 40 USD per month.",
      "Every full-time employee receives 24 days of paid vacation.",
    ]);
  });
  it("drops PDF headings (short lines without punctuation)", () => {
    const pdfText = "Employee Handbook 2026\nIt applies to every full-time and part-time employee.\nPaid time off\nEvery full-time employee receives 24 days\nof paid vacation.";
    expect(sentences(pdfText)).toEqual([
      "It applies to every full-time and part-time employee.",
      "Every full-time employee receives 24 days of paid vacation.",
    ]);
  });
  it("never invents text: every sentence comes from the document", () => {
    for (const part of builtInSummary(travel).split(/(?<=\.)\s/)) expect(travel).toContain(part);
  });
});

describe("built-in category", () => {
  it("recognizes common document types", () => {
    expect(builtInCategory("Travel and Expense Policy", travel)).toBe("Policy");
    expect(builtInCategory("Master Services Agreement", "This agreement is between the parties. Termination needs 60 days notice.")).toBe("Contract");
    expect(builtInCategory("Q3 2026 Sales Report", "Revenue grew 18% this quarter. Results by region.")).toBe("Report");
    expect(builtInCategory("Notes", "Bought milk.")).toBe("Other");
  });
});

describe("built-in facts", () => {
  it("finds amounts, durations, dates and percentages with their page", () => {
    const facts = builtInFacts([travel, "Launch on 14 February 2027. Revenue grew 18% in Q3 2026. Contact finance@acme.com"]);
    const values = facts.map((f) => f.value);
    expect(values).toEqual(expect.arrayContaining(["220 USD", "500 USD", "14 days", "30 days", "14 February 2027", "18%", "Q3 2026", "finance@acme.com"]));
    expect(facts.find((f) => f.value === "220 USD")).toMatchObject({ page: 1, label: "Amount: Hotel costs limited" });
    expect(facts.find((f) => f.value === "18%")!.page).toBe(2);
  });
  it("lists each value once", () => {
    const facts = builtInFacts(["Pay 30 days after. Again 30 days."]);
    expect(facts.filter((f) => f.value === "30 days")).toHaveLength(1);
  });
});

describe("checking AI facts against the text", () => {
  it("accepts values that are really in the document and rejects made-up ones", () => {
    expect(appearsIn("220 usd", travel)).toBe(true);
    expect(appearsIn("1,000 USD", "Budget: 1000 USD")).toBe(true);
    expect(appearsIn("999 USD", travel)).toBe(false);
    expect(appearsIn("", travel)).toBe(false);
  });
});
