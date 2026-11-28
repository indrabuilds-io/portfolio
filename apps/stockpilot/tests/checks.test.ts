import { describe, expect, it } from "vitest";
import { countDiffs, expiryState, fefo, supplierPerformance, unusualChanges } from "../lib/checks.ts";

describe("batches: first expiring, first out", () => {
  const buckets = [
    { batch_id: "late", expires_on: "2027-03-01", on_hand: 10 },
    { batch_id: null, expires_on: null, on_hand: 5 },
    { batch_id: "early", expires_on: "2026-12-01", on_hand: 4 },
  ];
  it("takes the earliest expiry first and unbatched stock last", () => {
    expect(fefo(buckets, 6)).toEqual([{ batch_id: "early", qty: 4 }, { batch_id: "late", qty: 2 }]);
    expect(fefo(buckets, 19)).toEqual([{ batch_id: "early", qty: 4 }, { batch_id: "late", qty: 10 }, { batch_id: null, qty: 5 }]);
  });
  it("refuses when there is not enough", () => {
    expect(fefo(buckets, 20)).toBeNull();
  });
  it("knows expired and soon", () => {
    expect(["2026-11-20", "2026-12-10", "2027-06-01", null].map((d) => expiryState(d, "2026-11-24"))).toEqual(["expired", "soon", "ok", "none"]);
  });
});

describe("stock count", () => {
  it("lists differences by value and ignores blank lines", () => {
    const r = countDiffs([
      { product_id: "a", name: "Mug", counted: 8, ledger: 10, cost_cents: 450 },
      { product_id: "b", name: "Grinder", counted: 3, ledger: 2, cost_cents: 8400 },
      { product_id: "c", name: "Filters", counted: 35, ledger: 35, cost_cents: 220 },
      { product_id: "d", name: "Tote", counted: null, ledger: 25, cost_cents: 380 },
    ]);
    expect(r).toMatchObject({ counted: 3, matching: 1, missing: 2, extra: 1, net_value_cents: 8400 - 900 });
    expect(r.diffs.map((d) => [d.name, d.diff])).toEqual([["Grinder", 1], ["Mug", -2]]);
  });
});

describe("unusual changes", () => {
  const m = (qty: number, kind: string, before = 50, reason = "") => ({ product_id: "p", name: "Mug", qty, kind, reason, created_at: "2026-11-20", on_hand_before: before });
  it("flags a big one-off removal, repeated losses and an outsized shipment", () => {
    const a = unusualChanges([m(-12, "adjust", 40, "Damaged"), m(-1, "adjust"), m(-2, "adjust"), m(-5, "ship"), m(-4, "ship"), m(-20, "ship"), m(-5, "ship")]);
    expect(a.map((x) => x.text)).toEqual([
      "12 removed in one adjustment (30% of the stock): “Damaged”.",
      "3 stock removals by adjustment, 15 units in total. Worth checking how it is stored or counted.",
      "A shipment of 20 when 5 is usual. Check the order, or plan for more demand.",
    ]);
  });
  it("stays quiet for normal activity", () => {
    expect(unusualChanges([m(-3, "adjust"), m(-5, "ship"), m(-6, "ship"), m(-5, "ship")])).toEqual([]);
  });
});

describe("supplier performance", () => {
  it("measures on-time share and real delivery time", () => {
    const p = supplierPerformance([
      { opened_at: "2026-10-01", expected_on: "2026-10-13", done_at: "2026-10-12" },
      { opened_at: "2026-10-20", expected_on: "2026-11-01", done_at: "2026-11-06" },
      { opened_at: "2026-11-02", expected_on: "2026-11-14", done_at: "2026-11-18" },
    ], 12);
    expect(p).toMatchObject({ orders: 3, onTimePct: 33, avgDays: 14.7, lateDays: 5 }); // 11, 17 and 16 days
    expect(p.summary).toBe("3 orders received, 33% on time. Takes 14.7 days on average (promises 12). Late orders arrived 5 days after the expected date. Plan with 15 days, not 12.");
    expect(supplierPerformance([], 5).summary).toBe("No received orders yet.");
  });
});
