// AI evaluation: drafted forms (as a model might return them) must pass the same design check as a hand-made form.
import { describe, expect, it } from "vitest";
import { checkDesign } from "../lib/fields.ts";

describe("FormForge design check on recorded drafts", () => {
  it("accepts a well-formed draft", () => {
    const r = checkDesign([
      { id: "q1", type: "short", label: "Your name", required: true },
      { id: "q2", type: "choice", label: "Which day?", options: ["Saturday", "Sunday"] },
    ]);
    expect("fields" in r && r.fields.length).toBe(2);
  });
  it("refuses unknown types, single-option choices and rules on later questions", () => {
    expect(checkDesign([{ id: "q1", type: "slider", label: "Rate us" }])).toEqual({ error: "Question 1: unknown question type." });
    expect(checkDesign([{ id: "q1", type: "choice", label: "Pick", options: ["Only one"] }])).toMatchObject({ error: expect.stringMatching(/two options/) });
    expect(checkDesign([
      { id: "q1", type: "short", label: "Name", showIf: { field: "q2", op: "answered" } },
      { id: "q2", type: "yesno", label: "Coming?" },
    ])).toMatchObject({ error: expect.stringMatching(/comes before it/) });
  });
});
