import { describe, expect, it } from "vitest";
import { busyFor, canChangeOnline, pickStaff, slotsForDay, staffOpenDays, staffSlotsForDay } from "../lib/slots.ts";
import { zonedToUtc } from "../lib/tz.ts";

const rules = { timezone: "UTC", bufferMin: 0, noticeHours: 0, horizonDays: 60, stepMin: 60 };
const now = new Date("2026-11-23T00:00:00Z");
const date = "2026-11-24"; // Tuesday
const at = (h: number) => zonedToUtc(date, h * 60, "UTC");

describe("several staff calendars", () => {
  const alex = { id: "alex", hours: [{ weekday: 2, start_min: 9 * 60, end_min: 12 * 60 }] };
  const priya = { id: "priya", hours: [{ weekday: 2, start_min: 11 * 60, end_min: 13 * 60 }] };

  it("lists each free time with the people free then", () => {
    const busy = new Map([["alex", [{ start: at(9), end: at(10) }]]]);
    const s = staffSlotsForDay(date, 60, [alex, priya], busy, new Set(), rules, now);
    expect(s.map((x) => [x.start.getUTCHours(), x.staff])).toEqual([[10, ["alex"]], [11, ["alex", "priya"]], [12, ["priya"]]]);
  });

  it("a day is closed only when nobody works", () => {
    const d = staffOpenDays(date, 2, 60, [alex, priya], new Map(), new Set(), rules, now);
    expect(d).toEqual([{ date, free: 4, closed: false }, { date: "2026-11-25", free: 0, closed: true }]);
  });

  it("'anyone' goes to the least busy person, then list order", () => {
    expect(pickStaff(["alex", "priya"], new Map([["alex", 3], ["priya", 1]]), ["alex", "priya"])).toBe("priya");
    expect(pickStaff(["priya", "alex"], new Map(), ["alex", "priya"])).toBe("alex");
    expect(pickStaff([], new Map(), [])).toBeNull();
  });
});

describe("cancellation window", () => {
  it("allows online changes only with enough notice", () => {
    expect(canChangeOnline(new Date("2026-11-24T12:00:00Z"), 24, new Date("2026-11-23T11:00:00Z"))).toBe(true);
    expect(canChangeOnline(new Date("2026-11-24T12:00:00Z"), 24, new Date("2026-11-23T13:00:00Z"))).toBe(false);
  });
});

describe("group sessions (capacity)", () => {
  const hours = [{ weekday: 2, start_min: 9 * 60, end_min: 12 * 60 }];
  it("keeps a group start open until full, but blocks overlapping starts", () => {
    const booked = [{ start: at(10), end: at(11), service_id: "yoga" }];
    const open = busyFor(booked, "yoga", 3);
    expect(slotsForDay(date, 60, hours, open, new Set(), { ...rules, stepMin: 30 }, now).map((d) => d.toISOString().slice(11, 16)))
      .toEqual(["09:00", "10:00", "11:00"]); // 09:30 and 10:30 overlap the class
    const full = busyFor([...booked, ...booked, ...booked], "yoga", 3);
    expect(slotsForDay(date, 60, hours, full, new Set(), rules, now).map((d) => d.getUTCHours())).toEqual([9, 11]);
    // Another service is blocked by the class as usual.
    expect(slotsForDay(date, 60, hours, busyFor(booked, "massage", 1), new Set(), rules, now).map((d) => d.getUTCHours())).toEqual([9, 11]);
  });
});
