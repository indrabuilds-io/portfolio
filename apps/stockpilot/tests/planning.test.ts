import { describe, expect, it } from "vitest";
import { plan } from "../lib/planning.ts";

const today = "2026-11-24";
const base = { on_hand: 30, incoming: 0, sold_30: 30, reorder_point: 10, reorder_qty: 20, lead_days: 5 };

describe("reorder planning with lead time", () => {
  it("dates the stockout and the order-by day", () => {
    const p = plan(base, today); // 1 a day, 30 left
    expect(p.stockoutOn).toBe("2026-12-24");
    expect(p.orderBy).toBe("2026-12-16"); // minus 5 lead + 3 safety
    expect(p.risk).toBe("ok");
    expect(p.suggestQty).toBe(0);
  });

  it("says when it is too late, with reasons and a quantity", () => {
    const p = plan({ ...base, on_hand: 6, lead_days: 12 }, today);
    expect(p.risk).toBe("late");
    expect(p.reasons).toEqual([
      "Sells about 1 a day; 6 on hand lasts about 6 days.",
      "The supplier takes 12 days to deliver.",
      "Should have been ordered by Nov 15: it will run out before new stock can arrive.",
      "Suggested order: 37 (covers delivery time plus 4 weeks of sales).",
    ]);
    expect(p.suggestQty).toBe(1 * (12 + 3 + 28) - 6);
  });

  it("order now / order soon windows", () => {
    expect(plan({ ...base, on_hand: 10 }, today).risk).toBe("order-now"); // order by Nov 26
    expect(plan({ ...base, on_hand: 20 }, today).risk).toBe("watch"); // order by Dec 6
  });

  it("stock on the way can cover the wait", () => {
    const p = plan({ ...base, on_hand: 4, incoming: 20 }, today);
    expect(p.risk).toBe("ok");
    expect(p.reasons).toContain("20 on the way covers the wait.");
  });

  it("never suggests less than the usual reorder quantity", () => {
    expect(plan({ ...base, on_hand: 9, sold_30: 3, reorder_qty: 50, lead_days: 90 }, today).suggestQty).toBe(50);
  });

  it("handles products that do not sell", () => {
    expect(plan({ ...base, sold_30: 0 }, today)).toMatchObject({ risk: "no-sales", suggestQty: 0, orderBy: null });
    expect(plan({ ...base, sold_30: 0, on_hand: 0 }, today)).toMatchObject({ risk: "out", suggestQty: 20 });
  });
});
