import { describe, expect, it } from "vitest";
import { detectPosted, freshness, overLimit, parseSalary, passes, readFilters, responseRates } from "../lib/g15-rules.ts";

const today = "2026-11-26";

describe("salary", () => {
  it("reads ranges, units and periods into yearly numbers, per currency", () => {
    expect(parseSalary("$120k–$150k / year")).toMatchObject({ currency: "USD", low: 120000, high: 150000, period: "year", yearlyHigh: 150000 });
    expect(parseSalary("€60,000 - 75,000")).toMatchObject({ currency: "EUR", low: 60000, high: 75000 });
    expect(parseSalary("₹25 LPA")).toMatchObject({ currency: "INR", low: 2_500_000, high: 2_500_000 });
    expect(parseSalary("INR 18-24 lakh")).toMatchObject({ currency: "INR", low: 1_800_000, high: 2_400_000 });
    expect(parseSalary("£45/hr")).toMatchObject({ currency: "GBP", period: "hour", yearlyHigh: 45 * 2080 });
    expect(parseSalary("$8,000 per month")).toMatchObject({ period: "month", yearlyHigh: 96000 });
    expect(parseSalary("CAD $95k")).toMatchObject({ currency: "CAD", high: 95000 });
    expect(parseSalary("Competitive")).toBeNull();
    expect(parseSalary("")).toBeNull();
  });
});

describe("posting date and freshness", () => {
  it("reads common ways a post says when it went up", () => {
    expect(detectPosted("Posted 3 days ago", today)).toBe("2026-11-23");
    expect(detectPosted("posted today", today)).toBe(today);
    expect(detectPosted("Posted yesterday by HR", today)).toBe("2026-11-25");
    expect(detectPosted("Posted 2 weeks ago", today)).toBe("2026-11-12");
    expect(detectPosted("Posted 30+ days ago", today)).toBe("2026-10-27");
    expect(detectPosted("Posted: 2026-11-20", today)).toBe("2026-11-20");
    expect(detectPosted("Posted on Nov 20, 2026", today)).toBe("2026-11-20");
    expect(detectPosted("Posted 5 November 2026", today)).toBe("2026-11-05");
    expect(detectPosted("We have 5 days of leave", today)).toBeNull(); // "days" without "posted"
  });
  it("stale after 30 days; falls back to the saved date", () => {
    expect(freshness("2026-11-23", "2026-11-25", today)).toMatchObject({ days: 3, stale: false, known: true, label: "3 days ago" });
    expect(freshness(null, "2026-10-01", today)).toMatchObject({ days: 56, stale: true, known: false });
    expect(freshness(today, today, today).label).toBe("today");
  });
});

describe("filters", () => {
  const job = { title: "Senior Frontend Engineer", seniority: "senior", location: "Remote (EU or India)", min_years: 5, salary: "$120k–$150k", posted_on: "2026-11-20", created_at: "2026-11-21T10:00:00Z" };
  it("each filter, and unknowns", () => {
    expect(passes(job, {}, today)).toBe(true);
    expect(passes(job, { maxYears: 4 }, today)).toBe(false);
    expect(passes({ ...job, min_years: null }, { maxYears: 2 }, today)).toBe(true); // not stated: kept
    expect(passes(job, { salaryMin: 140000, currency: "USD" }, today)).toBe(true);
    expect(passes(job, { salaryMin: 160000, currency: "USD" }, today)).toBe(false);
    expect(passes(job, { salaryMin: 1, currency: "EUR" }, today)).toBe(false); // no cross-currency guessing
    expect(passes({ ...job, salary: "" }, { salaryMin: 1 }, today)).toBe(false); // salary filter needs a stated salary
    expect(passes(job, { location: "india" }, today)).toBe(true);
    expect(passes(job, { role: "frontend senior" }, today)).toBe(true);
    expect(passes(job, { role: "backend" }, today)).toBe(false);
    expect(passes(job, { within: 3 }, today)).toBe(false);
    expect(passes({ ...job, posted_on: "2026-09-01" }, { hideStale: true }, today)).toBe(false);
  });
  it("reads the address bar safely", () => {
    expect(readFilters({ years: "3", salary: "90000", cur: "EUR", loc: " India ", role: "react", within: "14", fresh: "1" }))
      .toEqual({ maxYears: 3, salaryMin: 90000, currency: "EUR", location: "India", role: "react", within: 14, hideStale: true });
    expect(readFilters({ years: "-1", salary: "lots", cur: "BTC", within: "9999" })).toEqual({ maxYears: undefined, salaryMin: undefined, currency: "USD", location: undefined, role: undefined, within: undefined, hideStale: undefined });
  });
});

describe("daily limit and response rates", () => {
  it("stops at the limit with a reason", () => {
    expect(overLimit(9, 10)).toBeNull();
    expect(overLimit(10, 10)).toMatch(/^You have applied to 10 jobs today, your daily limit/);
  });
  it("groups by source and type; no percentage under 3", () => {
    const r = responseRates([
      { source: "paste", remote: "remote", replied: true }, { source: "paste", remote: "remote", replied: false },
      { source: "paste", remote: "hybrid", replied: true }, { source: "csv", remote: "remote", replied: false },
    ]);
    expect(r.bySource).toEqual([{ key: "paste", sent: 3, replied: 2, pct: 67 }, { key: "csv", sent: 1, replied: 0, pct: null }]);
    expect(r.byType[0]).toEqual({ key: "remote", sent: 3, replied: 1, pct: 33 });
    expect(r.total).toEqual({ sent: 4, replied: 2 });
  });
});

import { placeholders, replyDraft, resumeDraft } from "../lib/assist.ts";
import type { Match } from "../lib/match.ts";

describe("G15b drafts", () => {
  const p = { name: "Asha Rao", headline: "Full-stack developer · Next.js", years_experience: "3", github_url: "https://github.com/asha", portfolio_url: "" };
  const job = { title: "Frontend Engineer", company: "Kestrel" };
  it("reply drafts by kind; nothing for an auto-reply; placeholders block approval", () => {
    const i = replyDraft(p, job, "interview")!;
    expect(placeholders(i)).toEqual(["[day and time 1]", "[day and time 2]", "[day and time 3]"]);
    expect(replyDraft(p, job, "rejection")).toMatch(/any feedback/);
    expect(placeholders(replyDraft(p, job, "rejection")!)).toEqual([]);
    expect(replyDraft(p, job, "auto_reply")).toBeNull();
    expect(replyDraft(p, job, "other")).toBeNull();
    expect(placeholders("Hi [x]")).toEqual([]); // too short to be a placeholder
  });
  it("resume summary orders proven skills first and lists only proving projects", () => {
    const proj = { name: "DocuDesk", live_url: "https://docudesk.example" };
    const m = { rows: [
      { skill: "React", level: "strong", proof: [proj], need: "required" },
      { skill: "Go", level: "learning", proof: [], need: "nice" },
      { skill: "SQL", level: "working", proof: [], need: "required" },
    ], missing: [] } as unknown as Match;
    const r = resumeDraft(p, job, m);
    expect(r).toContain("A full-stack developer with 3 years of experience.");
    expect(r).toContain("React · SQL");
    expect(r).not.toContain("Go");
    expect(r).toContain("- DocuDesk — https://docudesk.example: React");
  });
});
