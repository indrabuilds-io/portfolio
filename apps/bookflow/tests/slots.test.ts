import { describe, expect, it } from "vitest";
import { slotsForDay } from "../lib/slots.ts";
import { formatTime, isValidZone, offsetMinutes, wallDate, zonedToUtc } from "../lib/tz.ts";

describe("time zones", () => {
  it("converts New York wall time to UTC in winter and summer", () => {
    expect(zonedToUtc("2026-01-15", 9 * 60, "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
    expect(zonedToUtc("2026-07-15", 9 * 60, "America/New_York").toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });

  it("handles half-hour zones and the date line", () => {
    expect(zonedToUtc("2026-03-01", 9 * 60, "Asia/Kolkata").toISOString()).toBe("2026-03-01T03:30:00.000Z");
    expect(wallDate(new Date("2026-03-01T20:00:00Z"), "Pacific/Auckland")).toBe("2026-03-02");
  });

  it("handles daylight-saving days in New York", () => {
    // 8 March 2026: clocks jump 02:00 → 03:00. 09:00 is EDT (UTC-4).
    expect(zonedToUtc("2026-03-08", 9 * 60, "America/New_York").toISOString()).toBe("2026-03-08T13:00:00.000Z");
    // 1 November 2026: clocks fall back. 09:00 is EST (UTC-5).
    expect(zonedToUtc("2026-11-01", 9 * 60, "America/New_York").toISOString()).toBe("2026-11-01T14:00:00.000Z");
    expect(offsetMinutes(new Date("2026-11-01T14:00:00Z"), "America/New_York")).toBe(-300);
  });

  it("accepts zones Intl can format even when missing from the list", () => {
    expect(isValidZone("Asia/Kolkata")).toBe(true);
    expect(isValidZone("Mars/Base")).toBe(false);
  });

  it("formats in the viewer's zone", () => {
    expect(formatTime(new Date("2026-01-15T14:00:00Z"), "Asia/Kolkata")).toBe("7:30 PM");
  });
});

describe("slots", () => {
  const rules = { timezone: "America/New_York", bufferMin: 10, noticeHours: 2, horizonDays: 60, stepMin: 30 };
  const hours = [
    { weekday: 4, start_min: 9 * 60, end_min: 12 * 60 },
    { weekday: 4, start_min: 13 * 60, end_min: 17 * 60 },
  ]; // Thursday with a lunch break
  const now = new Date("2026-01-01T00:00:00Z");

  it("fills the open hours with 30-minute steps and skips lunch", () => {
    const s = slotsForDay("2026-01-15", 60, hours, [], new Set(), rules, now);
    const times = s.map((d) => formatTime(d, rules.timezone));
    expect(times).toEqual(["9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM", "3:00 PM", "3:30 PM", "4:00 PM"]);
  });

  it("blocks slots that overlap a booking plus the buffer", () => {
    const busy = [{ start: new Date("2026-01-15T15:00:00Z"), end: new Date("2026-01-15T16:00:00Z") }]; // 10–11 am
    const times = slotsForDay("2026-01-15", 60, hours, busy, new Set(), rules, now).map((d) => formatTime(d, rules.timezone));
    expect(times).not.toContain("9:30 AM"); // would end 10:30
    expect(times).not.toContain("10:00 AM");
    expect(times).not.toContain("11:00 AM"); // inside the 10-minute buffer after 11:00
    expect(times).not.toContain("9:00 AM"); // ends 10:00, no room for the 10-minute buffer
    expect(times).toContain("1:00 PM");
  });

  it("respects days off, notice and other weekdays", () => {
    expect(slotsForDay("2026-01-15", 60, hours, [], new Set(["2026-01-15"]), rules, now)).toEqual([]);
    expect(slotsForDay("2026-01-16", 60, hours, [], new Set(), rules, now)).toEqual([]); // Friday: no hours
    const lateNow = new Date("2026-01-15T16:30:00Z"); // 11:30 am local + 2 h notice → from 1:30 pm
    const times = slotsForDay("2026-01-15", 60, hours, [], new Set(), rules, lateNow).map((d) => formatTime(d, rules.timezone));
    expect(times[0]).toBe("1:30 PM");
  });
});
