// AI evaluation: drafts (as a model might write them) run through the claims check before a person can approve them.
import { describe, expect, it } from "vitest";
import { checkClaims } from "../lib/assist.ts";

const skills = ["TypeScript", "React", "Next.js", "PostgreSQL"];
const projects = ["DocuDesk", "HelpDesk Lite", "TeamBoard"];

describe("OutreachOS claims check (recorded drafts)", () => {
  it("passes an honest draft", () => {
    expect(checkClaims("I built DocuDesk with React, TypeScript and PostgreSQL. I have not used Kubernetes yet but I am happy to learn.", skills, projects)).toEqual([]);
  });
  it("flags skills, projects and results that cannot be proven", () => {
    const w = checkClaims("I shipped PayFlow, used Kubernetes daily and grew signups by 40% for 2,000 users.", skills, projects);
    expect(w).toContain("Mentions Kubernetes, which is not in your skills.");
    expect(w).toContain("“PayFlow” is not one of your projects.");
    expect(w).toContain("Has numbers or results. Keep them only if you can show proof.");
  });
});
