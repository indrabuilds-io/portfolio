import { describe, expect, it } from "vitest";
import { checkEligibility, timezoneOverlap } from "../lib/eligibility.ts";

const e = (location: string, description = "", remote = "remote") => checkEligibility({ location, description, remote });

describe("eligibility", () => {
  it("India named → India-eligible, with the sentence as evidence", () => {
    const r = e("Remote — India or APAC time zones");
    expect(r.status).toBe("india");
    expect(r.evidence).toBe("Location: Remote — India or APAC time zones");
    expect(e("", "We hire engineers in India and Poland.").evidence).toBe("We hire engineers in India and Poland.");
  });

  it("anywhere → worldwide", () => {
    const r = e("Remote (worldwide)", "We hire anywhere in the world as full-time contractors.");
    expect(r.status).toBe("worldwide");
    expect(r.signals.map((s) => s.kind)).toContain("contract");
  });

  it("restricted places and work authorisation → restricted", () => {
    expect(e("Remote, US only").status).toBe("restricted");
    expect(e("Remote (EMEA)").status).toBe("restricted");
    expect(e("Remote", "You must be authorised to work in the UK.").status).toBe("restricted");
    expect(e("Remote", "Candidates must be based in Canada.").status).toBe("restricted");
  });

  it("an explicit exclusion wins over any mention of India", () => {
    const r = e("Remote", "We hire worldwide, except India and Brazil, for legal reasons.");
    expect(r.status).toBe("restricted");
    expect(r.reason).toBe("The posting excludes India.");
  });

  it("a company name is not evidence", () => {
    expect(e("", "Remote Data Entry Assistant at Global Remote Solutions. Earn from home.").status).toBe("unknown");
  });

  it("APAC / Asia → region (not a claim about India)", () => {
    expect(e("Remote (APAC)").status).toBe("region");
  });

  it("an office elsewhere → restricted; relocation is noted", () => {
    const r = e("Berlin, Germany (hybrid, 3 days in office)", "Relocation support available.", "hybrid");
    expect(r.status).toBe("restricted");
    expect(r.reason).toContain("relocation");
  });

  it("nothing said → unknown, never a guess", () => {
    const r = e("", "Remote friendly. WordPress and PHP.");
    expect(r).toMatchObject({ status: "unknown", evidence: "" });
  });
});

describe("time zone overlap", () => {
  it("converts an Eastern window to IST and checks it fits the day", () => {
    const t = timezoneOverlap("Must overlap 9am–5pm Eastern.")!;
    expect(t.local).toBe("19:30–03:30 IST");
    expect(t.inside).toBe(3.5); // 19:30–23:00
    expect(t.fits).toBe(false);
  });
  it("a European morning is fine from India", () => {
    const t = timezoneOverlap("Core hours 10:00-14:00 CET")!;
    expect(t.local).toBe("14:30–18:30 IST");
    expect(t.fits).toBe(true);
  });
  it("returns nothing when no window is given", () => {
    expect(timezoneOverlap("flexible hours")).toBeNull();
  });
});
