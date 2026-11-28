import { describe, expect, it } from "vitest";
import { guessPriority, similarBugs, similarity, terms } from "../lib/triage-rules.ts";

describe("built-in priority guess", () => {
  it("spots critical, high, low and defaults to medium", () => {
    expect(guessPriority("App crashes when I open the camera").priority).toBe("critical");
    expect(guessPriority("Checkout button is hidden on phones").priority).toBe("critical");
    expect(guessPriority("API returns 500 for new orders").priority).toBe("critical");
    expect(guessPriority("I can't log in with Google").priority).toBe("high");
    expect(guessPriority("Typo on the About page").priority).toBe("low");
    expect(guessPriority("Make the sidebar remember its width").priority).toBe("medium");
  });
  it("explains why, quoting the word it found", () => {
    expect(guessPriority("Upload fails for big photos").reason).toContain("“fails”");
  });
});

describe("similar bugs", () => {
  const others = [
    { ref: "WEB-1", title: "Profile photo upload fails", text: "Profile photo upload fails for large images, spinner forever", status: "fixed" },
    { ref: "WEB-2", title: "Typo on pricing page", text: "Typo on pricing page headline", status: "new" },
    { ref: "API-3", title: "Webhook sent twice", text: "Webhook events are delivered twice on timeout", status: "in_progress" },
  ];
  it("finds the duplicate and ignores unrelated bugs", () => {
    const r = similarBugs("Uploading a big profile picture never finishes", others);
    expect(r.map((x) => x.ref)).toEqual(["WEB-1"]);
  });
  it("finds nothing for a new kind of problem", () => {
    expect(similarBugs("Dark mode colours on settings", others)).toEqual([]);
  });
  it("scores identical text as 1 and handles empty text", () => {
    expect(similarity(terms("checkout button hidden"), terms("Checkout button hidden"))).toBe(1);
    expect(similarity(terms(""), terms("anything"))).toBe(0);
  });
});
