import { describe, expect, it } from "vitest";
import { daySummary, message, reminderAt, suggestions } from "../lib/insights.ts";

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 24, h, m));

describe("outbox messages", () => {
  it("writes short messages with the booking link", () => {
    const m = message("confirmation", { customer_name: "Priya Nair", service_name: "Strategy session", staff_name: "Alex Morgan", starts_at: at(14), link: "https://x/booking/abc", business: "Northwind Studio", tz: "UTC" });
    expect(m.subject).toBe("Booked: Strategy session, Tuesday, November 24 at 2:00 PM UTC");
    expect(m.body).toContain("Hi Priya,");
    expect(m.body).toContain("Strategy session with Alex Morgan");
    expect(m.body).toContain("https://x/booking/abc");
    expect(message("reminder", { customer_name: "A", service_name: "Intro call", starts_at: at(14), link: "l", business: "B", tz: "UTC" }).subject)
      .toBe("Reminder: Intro call, Tuesday, November 24 at 2:00 PM UTC");
  });
  it("reminds 24 hours before, never for bookings starting within 2 hours", () => {
    const now = at(8);
    expect(reminderAt(new Date(Date.UTC(2026, 10, 26, 10)), now)!.toISOString()).toBe("2026-11-25T10:00:00.000Z");
    expect(reminderAt(at(20), now)!.getTime()).toBe(now.getTime()); // less than a day away: remind now
    expect(reminderAt(at(9), now)).toBeNull();
  });
});

describe("day summary", () => {
  it("counts, names repeat no-shows and finds the longest free time", () => {
    const b = (h: number, name: string, email: string, staff: string) => ({ starts_at: at(h), ends_at: at(h + 1), customer_name: name, customer_email: email, staff_name: staff, status: "confirmed" });
    const s = daySummary([b(9, "Kenji Sato", "kenji@x.jp", "Alex Morgan"), b(10, "Aisha Khan", "aisha@x.co", "Priya Shah"), b(15, "Ravi", "ravi@x.in", "Alex Morgan")], {
      tz: "UTC", noShowEmails: new Set(["aisha@x.co"]), waitlist: 2, open: [{ start: at(9), end: at(17) }],
    });
    expect(s).toBe("3 bookings today, from 9:00 AM (Kenji Sato) to 3:00 PM. Alex 2, Priya 1. Missed a booking before: Aisha Khan. A quick reminder call may help. Longest free time: 11:00 AM–3:00 PM. 2 people are on the waitlist.");
    expect(daySummary([], { tz: "UTC", noShowEmails: new Set(), waitlist: 0, open: [] })).toBe("No bookings today.");
  });
});

describe("availability suggestions", () => {
  it("flags busy and quiet days, and waitlist demand", () => {
    const s = suggestions([
      { staff: "Alex Morgan", weekday: 2, openMin: 600, bookedMin: 540 },
      { staff: "Priya Shah", weekday: 1, openMin: 480, bookedMin: 30 },
      { staff: "Priya Shah", weekday: 3, openMin: 120, bookedMin: 0 }, // too few hours to call quiet
      { staff: "Alex Morgan", weekday: 4, openMin: 600, bookedMin: 300 },
    ], new Map([[5, 3]]));
    expect(s.map((x) => x.text)).toEqual([
      "Alex is 90% booked on Tuesdays. Consider adding hours that day.",
      "3 people are waiting for a time on Fridays.",
      "Priya is only 6% booked on Mondays. Fewer hours, or a special offer, could help.",
    ]);
  });
});
