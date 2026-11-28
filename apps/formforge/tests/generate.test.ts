import { describe, expect, it } from "vitest";
import { generateForm, improveQuestion, splitItems } from "../lib/generate.ts";

describe("form from a description", () => {
  it("splits a list, keeping options in brackets together", () => {
    expect(splitItems("name, email, which days (Sat, Sun) and T-shirt size")).toEqual(["name", "email", "which days (Sat, Sun)", "T-shirt size"]);
  });

  it("turns each item into a fitting question", () => {
    const r = generateForm("A volunteer sign-up asking for name, email, phone, which days they can help (Sat, Sun, Mon), T-shirt size, do they have a car and anything else");
    if ("error" in r) throw new Error(r.error);
    expect(r.title).toBe("Volunteer sign-up");
    expect(r.fields.map((f) => [f.type, f.label, f.required])).toEqual([
      ["short", "Full name", true],
      ["email", "Email", true],
      ["short", "Phone number", false],
      ["multi", "Which days can you help?", false],
      ["choice", "T-shirt size", false],
      ["yesno", "Do you have a car?", false],
      ["long", "Anything else", false],
    ]);
    expect(r.fields[3]!.options).toEqual(["Sat", "Sun", "Mon"]);
  });

  it("uses a sensible starting set when no questions are listed", () => {
    const job = generateForm("Job application for a junior designer");
    if ("error" in job) throw new Error(job.error);
    expect(job.fields.map((f) => f.type)).toEqual(["short", "email", "file", "long"]);
    const fb = generateForm("Customer feedback survey after a support chat");
    if ("error" in fb) throw new Error(fb.error);
    expect(fb.fields[0]!.type).toBe("rating");
  });

  it("asks for more when the description is too short", () => {
    expect(generateForm("form")).toMatchObject({ error: expect.stringContaining("Describe the form") });
  });
});

describe("better wording", () => {
  it("removes filler and shouting, adds the question mark", () => {
    expect(improveQuestion({ label: "Please tell us your company name", type: "short" }))
      .toEqual({ label: "Your company name", reasons: ["Shorter and more direct."] });
    // An indirect question is not cut into a fragment; the advice is to reword it.
    expect(improveQuestion({ label: "Could you please tell us how you heard about us", type: "short" }))
      .toEqual({ label: "Could you please tell us how you heard about us", reasons: [expect.stringContaining("Ask it directly")] });
    expect(improveQuestion({ label: "WHAT IS YOUR ORDER NUMBER", type: "short" }))
      .toEqual({ label: "What is your order number?", reasons: ["Capital letters read as shouting.", "Add a question mark."] });
  });
  it("makes leading questions neutral and splits double questions", () => {
    expect(improveQuestion({ label: "How great was our support?", type: "rating" })!.label).toBe("How was our support?");
    expect(improveQuestion({ label: "Don't you agree the app is easy to use?", type: "yesno" })!.label).toBe("Do you agree that the app is easy to use?");
    expect(improveQuestion({ label: "Was the staff friendly and helpful?", type: "yesno" }))
      .toEqual({ label: "Was the staff friendly?", reasons: ["It asked two things at once. Ask the other part as its own question."] });
  });
  it("leaves good questions alone", () => {
    expect(improveQuestion({ label: "How was our support?", type: "rating" })).toBeNull();
    expect(improveQuestion({ label: "Full name", type: "short" })).toBeNull();
  });
});
