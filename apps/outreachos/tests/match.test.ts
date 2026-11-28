import { describe, expect, it } from "vitest";
import { matchJob, niceToHave } from "../lib/match.ts";

const projects = [
  { id: "p1", name: "DocuDesk", tech: ["Next.js", "TypeScript", "PostgreSQL"], live_url: "https://d.example", github_url: "" },
  { id: "p2", name: "BugBoard", tech: ["React", "TypeScript"], live_url: "", github_url: "https://github.com/x/bb" },
];
const skills = [
  { name: "TypeScript", level: "strong" as const, evidence: "All apps" },
  { name: "React", level: "strong" as const, evidence: "" },
  { name: "PostgreSQL", level: "working" as const, evidence: "" },
  { name: "Docker", level: "learning" as const, evidence: "" },
];

describe("required vs nice to have", () => {
  it("a skill only in a 'nice to have' sentence is optional", () => {
    const d = "You know TypeScript and React.\nNice to have: Docker and GraphQL.";
    expect([...niceToHave(d, ["TypeScript", "React", "Docker", "GraphQL"])].sort()).toEqual(["Docker", "GraphQL"]);
    expect(niceToHave("Docker is required. Docker experience is a plus.", ["Docker"]).size).toBe(0);
  });
});

describe("job match + portfolio proof", () => {
  it("scores, explains and links every matching skill to the projects that prove it", () => {
    const m = matchJob({
      job: { skills: ["TypeScript", "React", "PostgreSQL", "GraphQL"], description: "TypeScript, React and PostgreSQL. GraphQL is a plus.", min_years: 2 },
      years: 2, skills, projects,
    });
    // required: TS 2×1, React 2×1, PostgreSQL 2×0.8 = 5.6 of 6; nice: GraphQL 0 of 1 → 5.6/7 = 80
    expect(m.score).toBe(80);
    expect(m.verdict).toBe("strong");
    expect(m.rows.find((r) => r.skill === "TypeScript")!.proof.map((p) => p.name)).toEqual(["DocuDesk", "BugBoard"]);
    expect(m.missing.map((r) => r.skill)).toEqual(["GraphQL"]);
    expect(m.lines).toEqual([
      "You have 3 of 3 required skills and 0 of 1 nice-to-have.",
      "3 of your 3 matching skills are backed by a live project.",
      "Asks for 2+ years; you have 2.",
    ]);
  });

  it("a skill without project proof counts less, and missing years cost points", () => {
    const m = matchJob({ job: { skills: ["Docker"], description: "Docker", min_years: 3 }, years: 1, skills, projects });
    // Docker learning, no project: 2 × 0.3 × 0.8 = 0.48 of 2 = 24 → minus 20 for 2 years short = 4
    expect(m.score).toBe(4);
    expect(m.verdict).toBe("weak");
    expect(m.lines).toContain("Still learning: Docker.");
    expect(m.lines).toContain("Asks for 3+ years; you have 1 (−20 points).");
  });

  it("never invents a match when the posting names nothing", () => {
    const m = matchJob({ job: { skills: [], description: "Great team!", min_years: null }, years: 1, skills, projects });
    expect(m.score).toBe(0);
    expect(m.lines[0]).toContain("nothing to compare");
  });
});
