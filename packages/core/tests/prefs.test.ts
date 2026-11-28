import { describe, expect, it } from "vitest";
import { ago, cleanPrefs, formatWhen, isTimeZone, safeHref } from "../src/prefs-rules.ts";

const kinds = [{ key: "booking", label: "" }, { key: "booking_change", label: "" }];
const pages = ["/app", "/app/hours", "/app/share"];

describe("preferences", () => {
  it("accepts real time zones only", () => {
    for (const z of ["UTC", "Asia/Kolkata", "America/New_York", "Europe/London"]) expect(isTimeZone(z)).toBe(true);
    for (const z of ["", "Mars/Olympus", "../etc", "x".repeat(80), 5, null]) expect(isTimeZone(z)).toBe(false);
  });
  it("drops anything the app does not allow", () => {
    expect(cleanPrefs({ timeZone: "Asia/Kolkata", muted: ["booking", "drop table", "booking"], startPage: "/app/hours" }, kinds, pages))
      .toEqual({ timeZone: "Asia/Kolkata", muted: ["booking"], startPage: "/app/hours" });
    expect(cleanPrefs({ timeZone: "Nope/Zone", muted: "booking", startPage: "https://evil.example" }, kinds, pages))
      .toEqual({ timeZone: null, muted: [], startPage: null });
  });
  it("shows times in the chosen zone and names it", () => {
    const d = new Date("2026-11-26T12:00:00Z");
    expect(formatWhen(d, "Asia/Kolkata")).toBe("26 Nov 2026, 17:30 Kolkata");
    expect(formatWhen(d, null)).toBe("26 Nov 2026, 12:00 UTC");
    expect(formatWhen(d, "Nope/Zone")).toBe("26 Nov 2026, 12:00 UTC");
  });
  it("relative times and safe links", () => {
    const now = Date.parse("2026-11-26T12:00:00Z");
    expect(ago(new Date(now - 20_000), now)).toBe("just now");
    expect(ago(new Date(now - 5 * 60_000), now)).toBe("5m ago");
    expect(ago(new Date(now - 3 * 3_600_000), now)).toBe("3h ago");
    expect(safeHref("/app/b/WEB-3")).toBe("/app/b/WEB-3");
    expect(safeHref("/app/f/1?tab=answers")).toBe("/app/f/1?tab=answers");
    for (const bad of ["https://evil.example", "//evil.example", "/admin", "javascript:alert(1)", 5]) expect(safeHref(bad)).toBe("/app");
  });
});
