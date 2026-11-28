import { describe, expect, it } from "vitest";
import { costMicros, formatUsd, isFeatureName } from "../src/ai-cost.ts";

describe("AI cost estimate", () => {
  it("prices Claude Opus 5.5 at $4 / $20 per million tokens", () => {
    expect(costMicros("claude-opus-5-5", 1_000_000, 0)).toBe(4_000_000);
    expect(costMicros("claude-opus-5-5", 0, 1_000_000)).toBe(20_000_000);
    expect(costMicros("claude-opus-5-5", 1200, 300)).toBe(1200 * 4 + 300 * 20); // $0.0108
  });
  it("uses the model that answered (fallbacks) and refuses to guess an unknown price", () => {
    expect(costMicros("claude-opus-4-8", 1000, 1000)).toBe(30_000);
    expect(costMicros("some-future-model", 1000, 1000)).toBeNull();
    expect(costMicros("claude-opus-5-5", -5, -5)).toBe(0);
  });
  it("formats small and large amounts", () => {
    expect(formatUsd(10_800)).toBe("$0.0108");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(2_345_000)).toBe("$2.35");
  });
  it("accepts only short identifier feature names", () => {
    expect(isFeatureName("reply_draft")).toBe(true);
    for (const bad of ["", "x", "Reply", "a b", "drop;table", "a".repeat(41), 5]) expect(isFeatureName(bad)).toBe(false);
  });
});
