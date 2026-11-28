import { describe, expect, it } from "vitest";
import { fieldKey } from "../lib/insight-rules.ts";

describe("detected fact → custom-field key (G5)", () => {
  it("turns “Kind: context” into “Kind (context)” — a key cannot contain a colon", () => {
    expect(fieldKey("Duration: success goals first")).toBe("Duration (success goals first)");
    expect(fieldKey("Amount: total fee")).toBe("Amount (total fee)");
    expect(fieldKey("Date")).toBe("Date");
  });
  it("collapses line breaks and spaces, and stays within 40 characters", () => {
    expect(fieldKey("Duration:\nsuccess   goals\nfirst")).toBe("Duration (success goals first)");
    const k = fieldKey("Amount: a very long description of what the amount pays for");
    expect(k.length).toBeLessThanOrEqual(40);
    expect(k.endsWith("…")).toBe(true);
    expect(k).not.toMatch(/:|\s{2}/);
  });
});
