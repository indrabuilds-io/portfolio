import { describe, expect, it } from "vitest";
import { countSteps, questionsComment, reportGaps, reportScore, summarize, type CheckBug } from "../lib/report-check.ts";

const base: CheckBug = {
  title: "Login sends me back to the login screen", description: "After entering the right password the app flashes the home screen and goes back to login.",
  steps: "1. Install 3.2.0\n2. Sign in with email\n3. Watch it bounce back", expected: "Stay signed in.", actual: "Back to the login screen.",
  environment: "Android 15 · Pixel 8 · app 3.2.0", severity: "blocker", found_in: "r1", from_form: false, files: 1, images: 1,
};

describe("steps", () => {
  it("counts numbered lines, arrows and single sentences", () => {
    expect(countSteps(base.steps)).toBe(3);
    expect(countSteps("Settings → Profile → upload a photo bigger than 5 MB.")).toBe(3);
    expect(countSteps("1. Open the shop 2. Add an item 3. Go to checkout")).toBe(3);
    expect(countSteps("Open /pricing and make the window about 950 px wide.")).toBe(1);
    expect(countSteps("")).toBe(0);
  });
});

describe("report gaps", () => {
  it("finds nothing missing in a complete report", () => {
    expect(reportGaps(base)).toEqual([]);
    expect(reportScore(base)).toEqual({ have: 5, of: 5 });
  });
  it("asks for what a developer needs", () => {
    const thin = { ...base, description: "Settings page is broken.", steps: "", expected: "", actual: "", environment: "Chrome", images: 0, files: 0, found_in: null };
    expect(reportGaps(thin).map((g) => g.key)).toEqual(["steps", "expected", "actual", "version", "screenshot", "vague", "release"]);
    expect(reportScore(thin)).toEqual({ have: 0, of: 5 });
  });
  it("does not ask the public for a release, nor for a screenshot of a server problem", () => {
    const api = { ...base, title: "Rate limit headers are missing on 429 responses", description: "We return 429 but without Retry-After, so SDKs retry instantly.",
      steps: "", expected: "", actual: "", environment: "", images: 0, files: 0, from_form: true, found_in: null };
    expect(reportGaps(api).map((g) => g.key)).toEqual(["steps", "expected", "env"]);
  });
});

describe("summary and questions", () => {
  it("summarises only what the report says", () => {
    expect(summarize(base)).toBe("Blocker: Login sends me back to the login screen. After entering the right password the app flashes the home screen and goes back to login. Expected “Stay signed in”, but got “Back to the login screen”. 3 steps to reproduce. Seen on Android 15 · Pixel 8 · app 3.2.0. 1 attachment.");
  });
  it("turns gaps into one friendly comment", () => {
    const c = questionsComment(reportGaps({ ...base, expected: "", environment: "" }));
    expect(c).toBe("To help us reproduce this, could you tell us:\n- What did you expect to happen?\n- Which browser or device were you using, and which version of the app?\nThank you!");
    expect(questionsComment([])).toBe("");
  });
});
