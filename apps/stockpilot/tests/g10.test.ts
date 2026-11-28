import { describe, expect, it } from "vitest";
import { checkBarcode, combos, demandTrend, ean13, gs1CheckDigit, parseOptions, sameOptions, variantLabel, variantSku, weeklySeries } from "../lib/g10-rules.ts";

describe("variants", () => {
  it("parses options and makes every combination in order", () => {
    const r = parseOptions("Size: S, M, L; Colour: Red, Blue");
    if ("error" in r) throw new Error(r.error);
    const c = combos(r.options);
    expect(c).toHaveLength(6);
    expect(variantLabel(c[0]!)).toBe("S / Red");
    expect(variantLabel(c[5]!)).toBe("L / Blue");
    expect(variantSku("TEE-BAR", c[1]!)).toBe("TEE-BAR-S-BLUE");
  });
  it("refuses bad input with a clear reason", () => {
    expect(parseOptions("")).toHaveProperty("error");
    expect(parseOptions("Size S M L")).toHaveProperty("error");
    expect(parseOptions("Size: S; size: M")).toHaveProperty("error");
    expect(parseOptions("A: 1,2,3,4,5,6,7,8; B: 1,2,3,4,5,6,7")).toMatchObject({ error: expect.stringContaining("56 variants") });
  });
  it("drops duplicate values and compares options ignoring order and case", () => {
    const r = parseOptions("Size: S, S, M");
    expect("options" in r && r.options[0]![1]).toEqual(["S", "M"]);
    expect(sameOptions({ Size: "S", Colour: "Red" }, { colour: "red", size: "s" })).toBe(true);
    expect(sameOptions({ Size: "S" }, { Size: "M" })).toBe(false);
  });
});

describe("barcodes", () => {
  it("checks the GS1 check digit for EAN-13, UPC-A and EAN-8", () => {
    expect(checkBarcode("4006381333931")).toMatchObject({ ok: true, kind: "EAN-13" });
    expect(checkBarcode("036000291452")).toMatchObject({ ok: true, kind: "UPC-A" });
    expect(checkBarcode("96385074")).toMatchObject({ ok: true, kind: "EAN-8" });
    const bad = checkBarcode("4006381333932");
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("should be 1");
  });
  it("cleans spaces and accepts own labels without a check digit", () => {
    expect(checkBarcode(" 4006 3813 3393 1 ").code).toBe("4006381333931");
    expect(checkBarcode("SHELF-A12")).toMatchObject({ ok: true, kind: "other", code: "SHELFA12" });
    expect(checkBarcode("12<script>").ok).toBe(false);
  });
  it("makes valid demo codes", () => {
    expect(gs1CheckDigit("400638133393")).toBe(1);
    expect(checkBarcode(ean13("500000000001")).ok).toBe(true);
  });
});

describe("demand trend", () => {
  const today = new Date("2026-11-26T12:00:00Z"); // a Thursday
  it("puts sales into weeks, newest last, gaps as zero", () => {
    const s = weeklySeries([{ week: "2026-11-23", qty: 4 }, { week: "2026-11-09", qty: 7 }, { week: "2025-01-06", qty: 99 }], today);
    expect(s).toHaveLength(12);
    expect(s.at(-1)).toBe(4);
    expect(s.at(-3)).toBe(7);
    expect(s.reduce((a, b) => a + b)).toBe(11);
  });
  it("compares full weeks only, so this partial week does not count", () => {
    const flat = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 0];
    expect(demandTrend(flat).trend).toBe("steady");
  });
  it("labels rising, falling, new and no sales", () => {
    expect(demandTrend([0, 0, 0, 2, 2, 2, 2, 4, 4, 4, 4, 1])).toMatchObject({ trend: "rising", change: 100 });
    expect(demandTrend([0, 0, 0, 6, 6, 6, 6, 3, 3, 3, 3, 1])).toMatchObject({ trend: "falling", change: -50 });
    expect(demandTrend([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 0]).trend).toBe("new");
    expect(demandTrend(new Array(12).fill(0)).trend).toBe("no-sales");
    expect(demandTrend([0, 0, 0, 10, 10, 10, 10, 11, 11, 11, 11, 0])).toMatchObject({ trend: "steady", change: 10 });
  });
});
