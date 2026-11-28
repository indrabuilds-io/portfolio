import { describe, expect, it } from "vitest";
import { csvToJobs, detectSalary, detectSkills, fingerprint, minYears, parseCsv, parseJobPosting, safeUrl } from "../lib/job-parse.ts";

const POSTING = `Senior Full-Stack Engineer at Brightwave
Location: Remote (worldwide)
Salary: $90k – $120k per year

Brightwave is hiring a full-stack engineer to build our customer dashboard.
You have 4+ years of experience with TypeScript, React and Next.js, Node.js and PostgreSQL.
Nice to have: experience with LLM APIs (OpenAI or Anthropic) and Playwright tests. We use Docker and GitHub Actions.`;

describe("reading a pasted posting", () => {
  it("finds the main fields", () => {
    const j = parseJobPosting(POSTING);
    expect(j.title).toBe("Senior Full-Stack Engineer");
    expect(j.company).toBe("Brightwave");
    expect(j.location).toBe("Remote (worldwide)");
    expect(j.remote).toBe("remote");
    expect(j.seniority).toBe("senior");
    expect(j.min_years).toBe(4);
    expect(j.salary).toBe("$90k – $120k per year");
    expect(j.skills).toEqual(expect.arrayContaining(["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "LLM / AI APIs", "Playwright", "Docker", "CI/CD"]));
    expect(j.skills).not.toContain("Java");
    expect(j.skills).not.toContain("React Native");
  });

  it("reads labelled fields and other title styles", () => {
    expect(parseJobPosting("Job title: Junior Frontend Developer\nCompany: Kestrel Apps\nLocation: Berlin (hybrid)").remote).toBe("hybrid");
    const d = parseJobPosting("Backend Developer — Orbitly\nWe work on-site in Austin.");
    expect([d.title, d.company, d.remote]).toEqual(["Backend Developer", "Orbitly", "onsite"]);
    expect(parseJobPosting("Data Engineer\nNo other info").company).toBe("");
  });

  it("reads salaries and years only as written", () => {
    expect(detectSalary("Pay: ₹18–24 LPA")).toBe("₹18–24 LPA");
    expect(detectSalary("€60,000 - €75,000 per annum")).toBe("€60,000 - €75,000 per annum");
    expect(detectSalary("competitive pay")).toBe("");
    expect(minYears("at least 2 years of professional experience")).toBe(2);
    expect(minYears("2-4 years experience")).toBe(2);
    expect(minYears("no experience needed")).toBeNull();
  });

  it("does not mistake JavaScript for Java or words for Go", () => {
    expect(detectSkills("JavaScript and TypeScript")).not.toContain("Java");
    expect(detectSkills("ready to go live")).not.toContain("Go");
    expect(detectSkills("Golang services")).toContain("Go");
    // "js" inside Next.js / Node.js is not JavaScript.
    expect(detectSkills("Next.js and Node.js, PostgreSQL")).not.toContain("JavaScript");
    expect(detectSkills("Strong JS, TS and CSS")).toEqual(expect.arrayContaining(["JavaScript", "TypeScript"]));
  });
});

describe("duplicates and links", () => {
  it("treats Sr./Senior and punctuation as the same job", () => {
    expect(fingerprint("Brightwave Inc.", "Sr. Full-Stack Engineer")).toBe(fingerprint("brightwave inc", "Senior Full Stack Engineer"));
    expect(fingerprint("A", "Frontend")).not.toBe(fingerprint("A", "Backend"));
  });
  it("keeps only http(s) links", () => {
    expect(safeUrl("https://jobs.example.com/1")).toBe("https://jobs.example.com/1");
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl("not a url")).toBe("");
  });
});

describe("CSV import", () => {
  it("parses quotes, commas and new lines inside cells", () => {
    expect(parseCsv('a,b\n"x, y","line1\nline2"\n"say ""hi""",z\n')).toEqual([["a", "b"], ["x, y", "line1\nline2"], ['say "hi"', "z"]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("maps columns by name and lists rows it skipped", () => {
    const r = csvToJobs(parseCsv("Company,Job Title,Link,Description\nOrbitly,React Developer,https://x.io/1,Remote role with React and TypeScript\n,Missing company,,\n"));
    expect(r.error).toBeNull();
    expect(r.jobs).toHaveLength(1);
    expect(r.jobs[0]).toMatchObject({ company: "Orbitly", title: "React Developer", url: "https://x.io/1", remote: "remote" });
    expect(r.jobs[0]!.skills).toEqual(expect.arrayContaining(["React", "TypeScript"]));
    expect(r.skipped).toEqual([3]);
    expect(csvToJobs(parseCsv("name,url\nx,y")).error).toContain("title");
  });
});
