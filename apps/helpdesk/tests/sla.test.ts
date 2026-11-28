import { describe, expect, it } from "vitest";
import { SLA_HOURS, slaState } from "../lib/sla.ts";

const t = (priority: "urgent" | "high" | "normal" | "low", hoursAgo: number) => ({
  priority, created_at: new Date(Date.parse("2026-11-26T12:00:00Z") - hoursAgo * 3_600_000), first_response_at: null, status: "open" as const,
});
const now = Date.parse("2026-11-26T12:00:00Z");

describe("reply-time targets (G6)", () => {
  it("uses the defaults when the workspace has none", () => {
    expect(slaState(t("normal", 23), now)).toEqual({ overdue: false, minutes: 60 });
    expect(slaState(t("urgent", 2), now)?.overdue).toBe(true);
    expect(SLA_HOURS).toEqual({ urgent: 1, high: 4, normal: 24, low: 48 });
  });
  it("uses the workspace's own targets when given", () => {
    const hours = { urgent: 2, high: 4, normal: 8, low: 72 };
    expect(slaState(t("normal", 9), now, hours)).toEqual({ overdue: true, minutes: 60 });
    expect(slaState(t("urgent", 1), now, hours)).toEqual({ overdue: false, minutes: 60 });
  });
  it("no clock once answered or closed", () => {
    expect(slaState({ ...t("urgent", 5), first_response_at: new Date() }, now)).toBeNull();
    expect(slaState({ ...t("urgent", 5), status: "solved" as never }, now)).toBeNull();
  });
});
