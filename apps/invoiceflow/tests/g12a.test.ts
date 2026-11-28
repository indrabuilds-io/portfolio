import { describe, expect, it } from "vitest";
import { allocatePayment, checkSplit, isCurrency, sumByCurrency } from "../lib/money.ts";

describe("several currencies", () => {
  it("adds per currency, never converts, main currency first", () => {
    const r = sumByCurrency([{ currency: "USD", amount: 1000 }, { currency: "EUR", amount: 120000 }, { currency: "USD", amount: 500 }, { currency: "GBP", amount: 0 }], "USD");
    expect(r.list).toEqual([["USD", 1500], ["EUR", 120000]]);
    expect(r.text).toBe("$15.00 + €1,200.00");
    expect(sumByCurrency([], "EUR").text).toBe("€0.00");
  });
  it("accepts only real currency codes", () => {
    expect(isCurrency("INR")).toBe(true);
    expect(isCurrency("XYZ")).toBe(false);
    expect(isCurrency("usd")).toBe(false);
  });
});

describe("one payment across invoices", () => {
  const open = [
    { id: "b", due_date: "2026-10-01", number: 7, balance: 30000 },
    { id: "a", due_date: "2026-09-01", number: 9, balance: 10000 },
    { id: "c", due_date: "2026-10-01", number: 5, balance: 5000 },
    { id: "z", due_date: "2026-08-01", number: 1, balance: 0 },
  ];
  it("pays the oldest due first (then the lowest number), and reports any extra", () => {
    expect(allocatePayment(20000, open)).toEqual({ parts: [{ id: "a", amount: 10000 }, { id: "c", amount: 5000 }, { id: "b", amount: 5000 }], left: 0 });
    expect(allocatePayment(50000, open).left).toBe(5000);
  });
  it("checks a hand-edited split", () => {
    const bal = new Map(open.map((o) => [o.id, o.balance]));
    expect(checkSplit(15000, [{ id: "a", amount: 10000 }, { id: "b", amount: 5000 }], bal)).toBeNull();
    expect(checkSplit(15000, [{ id: "a", amount: 10000 }], bal)).toContain("add up to 100.00");
    expect(checkSplit(15000, [{ id: "a", amount: 15000 }], bal)).toContain("more than that invoice");
    expect(checkSplit(100, [{ id: "x", amount: 100 }], bal)).toContain("not open");
    expect(checkSplit(200, [{ id: "a", amount: 100 }, { id: "a", amount: 100 }], bal)).toContain("twice");
    expect(checkSplit(0, [], bal)).toContain("at least one");
  });
});
