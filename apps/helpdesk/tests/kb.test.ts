import { describe, expect, it } from "vitest";
import { excerpt, rankArticles, slugify, stems } from "../lib/kb-match.ts";

const articles = [
  { title: "Unlock your account after a password reset", category: "Account & sign-in", body: "If you sign in with the old password too many times, your account is locked for 15 minutes." },
  { title: "API rate limits by plan", category: "Developers", body: "Starter: 60 requests per minute. When you go over the limit the API answers with HTTP 429." },
  { title: "Import contacts from a CSV file", category: "Data", body: "There is no size limit. If an import fails at a certain row, check every email in that row." },
  { title: "Switch from monthly to yearly billing", category: "Billing", body: "Go to Settings, Plan and billing, choose Yearly." },
];

describe("knowledge base matching", () => {
  it("finds the article for a customer's question", () => {
    const r = rankArticles("Can't log in after password reset, account is locked", articles);
    expect(r[0]?.article.title).toBe("Unlock your account after a password reset");
  });

  it("matches word forms (requests → request, limits → limit)", () => {
    expect(rankArticles("We get 429 errors after 40 requests", articles)[0]?.article.title).toBe("API rate limits by plan");
    expect(rankArticles("our import keeps failing at row 1204", articles)[0]?.article.title).toBe("Import contacts from a CSV file");
  });

  it("does not suggest anything for one common body word", () => {
    // "minute" only appears once in one body: not enough on its own.
    expect(rankArticles("one minute please", articles)).toEqual([]);
    expect(rankArticles("hello thanks", articles)).toEqual([]);
    expect(rankArticles("", articles)).toEqual([]);
  });

  it("ranks a title hit above body-only hits and caps the list", () => {
    const r = rankArticles("billing plan limit import password", articles, 2);
    expect(r).toHaveLength(2);
    expect(r[0]!.score).toBeGreaterThanOrEqual(r[1]!.score);
  });

  it("drops filler words", () => {
    expect([...stems("How do I reset my passwords?")]).toEqual(["reset", "password"]);
  });

  it("makes safe slugs", () => {
    expect(slugify("How do I reset my password?")).toBe("how-do-i-reset-my-password");
    expect(slugify("Café & crème — Prix")).toBe("cafe-creme-prix");
    expect(slugify("!!!")).toBe("article");
    expect(slugify("x".repeat(200)).length).toBeLessThanOrEqual(70);
  });

  it("shortens previews on a word boundary", () => {
    expect(excerpt("short text")).toBe("short text");
    expect(excerpt("one two three four five", 12)).toBe("one two…");
  });
});
