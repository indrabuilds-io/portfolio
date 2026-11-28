import { describe, expect, it } from "vitest";
import { bestSavedReply, builtInDraft } from "../lib/draft-rules.ts";

const saved = [
  { title: "Password reset", body: "Hi {{name}},\n\nYou can reset your password from the sign-in page with 'Forgot password'." },
  { title: "Refund processed", body: "Hi {{name}},\n\nI've processed the refund. It shows on your statement within 5–10 business days." },
];

describe("built-in reply draft", () => {
  it("picks the saved reply that fits and fills in the first name", () => {
    expect(bestSavedReply("I forgot my password and can't sign in", saved)?.title).toBe("Password reset");
    const d = builtInDraft({ customer: "Maria Lopez", subject: "Password help", lastCustomer: "I forgot my password", agent: "Alex", saved });
    expect(d.text.startsWith("Hi Maria,")).toBe(true);
    expect(d.why).toContain("Password reset");
  });

  it("never picks a reply that claims an action already happened", () => {
    // "Refund processed" fits the words, but only a person knows if the refund was really made.
    expect(bestSavedReply("Where is my refund? I was charged twice", saved)).toBeNull();
    const d = builtInDraft({ customer: "Maria Lopez", subject: "Refund please", lastCustomer: "Still no refund", agent: "Alex", saved });
    expect(d.text).not.toContain("processed");
    expect(d.why).toContain("holding reply");
  });

  it("writes a holding reply when nothing fits", () => {
    expect(bestSavedReply("The export button makes the page blank", saved)).toBeNull();
    const d = builtInDraft({ customer: "Sam", subject: "Export broken", lastCustomer: "Blank page on export", agent: "Alex Morgan", saved });
    expect(d.text).toContain("Hi Sam,");
    expect(d.text).toContain("“Export broken”");
    expect(d.text.endsWith("Alex Morgan")).toBe(true);
  });
});
