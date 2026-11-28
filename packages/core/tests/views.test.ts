import { describe, expect, it } from "vitest";
import { MAX_BULK, bulkIds, bulkMessage, cleanQuery, cleanViewName, isListPath, queryOf } from "../src/views-rules.ts";

describe("saved views", () => {
  it("keeps plain filters, sorted, and drops one-off flags", () => {
    expect(cleanQuery("?view=mine&q=refund")).toBe("?q=refund&view=mine");
    expect(cleanQuery("q=a&moved=trash&saved=1")).toBe("?q=a");
    expect(cleanQuery("?bad key=1&q=")).toBe("");
    expect(cleanQuery(`?q=${"x".repeat(300)}`)).toBe("");
    expect(cleanQuery(5)).toBe("");
  });
  it("same filters in a different order count as the same view", () => {
    expect(queryOf({ view: "mine", q: "refund", folder: undefined })).toBe(cleanQuery("?q=refund&view=mine"));
  });
  it("only in-app list paths and sensible names", () => {
    expect(isListPath("/app")).toBe(true);
    expect(isListPath("/app/products")).toBe(true);
    for (const p of ["/", "/app/../admin", "https://x", "/app?x=1", 5]) expect(isListPath(p)).toBe(false);
    expect(cleanViewName("  Urgent   and mine ")).toBe("Urgent and mine");
    expect(cleanViewName("")).toBeNull();
    expect(cleanViewName("x".repeat(41))).toBeNull();
  });
});

describe("bulk actions", () => {
  it("takes unique, well-formed ids up to the cap", () => {
    const u = "3f2a6c1e-1111-4222-8333-444455556666";
    expect(bulkIds([u, u, "nope", 5, "' or 1=1"])).toEqual([u]);
    expect(bulkIds(["12", "x12", "7"], /^\d{1,9}$/)).toEqual(["12", "7"]);
    const many = Array.from({ length: 150 }, (_, i) => String(i));
    expect(bulkIds(many, /^\d+$/)).toHaveLength(MAX_BULK);
  });
  it("says plainly what happened", () => {
    expect(bulkMessage(3, 3, ["document", "documents"], "moved to the trash")).toBe("3 documents moved to the trash.");
    expect(bulkMessage(1, 1, ["ticket", "tickets"], "closed")).toBe("1 ticket closed.");
    expect(bulkMessage(1, 3, ["bug", "bugs"], "assigned to you")).toBe("1 of 3 bugs assigned to you (2 could not be changed).");
  });
});
