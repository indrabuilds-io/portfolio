import { describe, expect, it } from "vitest";
import { checkClaims, classifyReply, coverLetter, interviewQuestions, offerQuestions, shortMessage, yearly } from "../lib/assist.ts";
import { matchJob } from "../lib/match.ts";

const profile = { name: "Alex Morgan", headline: "Full-stack developer", years_experience: "1.5", github_url: "", portfolio_url: "https://alex.example" };
const projects = [
  { id: "1", name: "DocuDesk", tech: ["Next.js", "TypeScript", "PostgreSQL"], live_url: "https://docudesk.example", github_url: "" },
  { id: "2", name: "BugBoard", tech: ["React", "TypeScript"], live_url: "https://bugboard.example", github_url: "" },
];
const skills = [
  { name: "TypeScript", level: "strong" as const, evidence: "" }, { name: "React", level: "strong" as const, evidence: "" },
  { name: "Next.js", level: "strong" as const, evidence: "" }, { name: "PostgreSQL", level: "working" as const, evidence: "" },
];
const m = matchJob({ job: { skills: ["TypeScript", "React", "PostgreSQL", "Docker"], description: "TypeScript, React, PostgreSQL and Docker.", min_years: null }, years: 1.5, skills, projects });
const job = { title: "Full-Stack Engineer", company: "Brightwave" };

describe("drafts", () => {
  it("cover letter uses only real skills and real projects, and is honest about gaps", () => {
    const c = coverLetter(profile, job, m);
    expect(c).toContain("Dear Brightwave hiring team,");
    expect(c).toContain("I'm applying for the Full-Stack Engineer role. I'm a full-stack developer.");
    expect(coverLetter({ ...profile, headline: "Engineer · React" }, job, m)).toContain("I'm an engineer.");
    expect(c).toContain("- DocuDesk (https://docudesk.example): built with TypeScript and PostgreSQL.");
    expect(c).toContain("- BugBoard (https://bugboard.example): built with TypeScript and React.");
    expect(c).toContain("I haven't used Docker in a project yet");
    expect(checkClaims(c, skills.map((s) => s.name), projects.map((p) => p.name))).toEqual([]);
  });

  it("short message stays short", () => {
    const s = shortMessage(profile, job, m);
    expect(s.length).toBeLessThan(300);
    expect(s).toContain("Brightwave");
  });

  it("claims check flags invented skills, projects and numbers", () => {
    const w = checkClaims("I have deep Kubernetes experience. I built Rocketship, which increased sales by 40%.", ["TypeScript"], ["DocuDesk"]);
    expect(w).toEqual([
      "Mentions Kubernetes, which is not in your skills.",
      "“Rocketship” is not one of your projects.",
      "Has numbers or results. Keep them only if you can show proof.",
    ]);
  });
});

describe("replies", () => {
  it("sorts common replies and quotes the deciding sentence", () => {
    const i = classifyReply("Hi Alex,\nThanks for applying. We'd like to invite you to an interview next week. Please share your availability.", "Orbitly");
    expect(i.kind).toBe("interview");
    expect(i.evidence).toBe("We'd like to invite you to an interview next week.");
    expect(i.stage).toBe("interview");
    expect(classifyReply("Unfortunately we have decided to move forward with other candidates.").kind).toBe("rejection");
    expect(classifyReply("We are pleased to offer you the position.").kind).toBe("offer");
    expect(classifyReply("Could you please send your notice period and salary expectations?").kind).toBe("info_request");
    expect(classifyReply("We have received your application. This is an automated message.").kind).toBe("auto_reply");
    expect(classifyReply("Hello!").kind).toBe("other");
  });
});

describe("interview prep and offers", () => {
  it("asks about your real projects and the job's skills", () => {
    const q = interviewQuestions({ ...job, seniority: "unknown" }, m);
    expect(q[0]!.text).toContain("Walk me through DocuDesk");
    expect(q.some((x) => x.text.includes("This role uses Docker"))).toBe(true);
    expect(q.some((x) => x.group === "System design")).toBe(true); // PostgreSQL is in the job
  });

  it("compares pay yearly and lists questions for anything unclear", () => {
    expect(yearly({ amount: 200000, period: "month" })).toBe(2400000);
    expect(yearly({ amount: 20, period: "hour" })).toBe(41600);
    const q = offerQuestions({ job_id: "x", title: "", company: "", amount: 5000, currency: "USD", period: "month", contract: "contractor", hours: "", leave_days: null, benefits: "", deadline: null });
    expect(q).toContain("How are payments made to India (currency, transfer fees, invoice schedule)?");
    expect(q).toContain("How many days of paid leave are included, and which public holidays?");
    expect(q).not.toContain("What is the exact pay, and is it before or after tax?");
  });
});
