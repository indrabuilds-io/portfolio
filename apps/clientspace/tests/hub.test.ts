import { describe, expect, it } from "vitest";
import { activitySummary, expiryDate, expiryState, needsReminder, progress, reminderMessage } from "../lib/hub.ts";

const now = Date.parse("2026-11-24T12:00:00Z");
const today = "2026-11-24";

describe("progress hub", () => {
  it("counts milestones, finds the next one and late ones", () => {
    const p = progress([
      { id: "a", title: "Kick-off", due_date: "2026-11-01", done_at: "2026-11-01" },
      { id: "b", title: "Design", due_date: "2026-11-20", done_at: null },
      { id: "c", title: "Launch", due_date: "2026-12-20", done_at: null },
    ], today);
    expect(p).toMatchObject({ done: 1, total: 3, pct: 33, late: 1 });
    expect(p.next?.title).toBe("Design");
    expect(progress([], today).pct).toBe(0);
  });
});

describe("portal link expiry", () => {
  it("expires after the chosen days, never when 'never'", () => {
    expect(expiryDate("never", now)).toBeNull();
    expect(expiryDate("7", now)!.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(expiryDate("5", now)).toBeNull(); // only the offered choices
    expect(expiryState("2026-11-26T00:00:00Z", now)).toEqual({ expired: false, daysLeft: 2 });
    expect(expiryState("2026-11-24T11:00:00Z", now).expired).toBe(true);
  });
});

describe("approval reminders", () => {
  const base = { status: "pending", created_at: "2026-11-23T12:00:00Z", due_date: null, reminded_at: null };
  it("nudges after 3 days or when due tomorrow, but not twice in 2 days", () => {
    expect(needsReminder(base, now)).toBe(false);
    expect(needsReminder({ ...base, created_at: "2026-11-20T12:00:00Z" }, now)).toBe(true);
    expect(needsReminder({ ...base, due_date: "2026-11-25" }, now)).toBe(true);
    expect(needsReminder({ ...base, created_at: "2026-11-20T12:00:00Z", reminded_at: "2026-11-23T12:00:00Z" }, now)).toBe(false);
    expect(needsReminder({ ...base, status: "approved", created_at: "2026-11-01T00:00:00Z" }, now)).toBe(false);
  });
  it("writes a short message with the portal link", () => {
    const m = reminderMessage("Hannah Lee", "Northwind Studio", [{ title: "Pricing page", due_date: "2026-11-28" }], "https://x/portal/abc");
    expect(m).toBe("Hi Hannah,\n\nA quick reminder: this item is waiting for your approval:\n- Pricing page (needed by Nov 28)\n\nYou can approve or ask for changes here: https://x/portal/abc\n\nThanks!\nNorthwind Studio");
  });
});

describe("activity summary", () => {
  it("summarises only real log lines and open items", () => {
    const acts = [
      { actor: "Hannah", from_client: true, text: "approved Scope of work", created_at: "2026-11-20T00:00:00Z" },
      { actor: "Hannah", from_client: true, text: "uploaded logo.png", created_at: "2026-11-21T00:00:00Z" },
      { actor: "Alex", from_client: false, text: "asked for approval: Pricing page", created_at: "2026-11-22T00:00:00Z" },
      { actor: "Hannah", from_client: true, text: "approved Old thing", created_at: "2026-10-01T00:00:00Z" }, // older than 14 days
    ];
    expect(activitySummary(acts, { approvalsWaiting: 2, approvalsLate: 1, requestsOpen: 1, tasksOpen: 0 }, now)).toBe(
      "Last 14 days: the client approved 1 item, uploaded 1 file. Your team sent 1 item for approval and shared 0 files. Open now: 2 approvals waiting (1 past its date), 1 file request open.",
    );
    expect(activitySummary([], { approvalsWaiting: 0, approvalsLate: 0, requestsOpen: 0, tasksOpen: 0 }, now))
      .toBe("Last 14 days: no activity from the client. Nothing is waiting on the client.");
  });
});
