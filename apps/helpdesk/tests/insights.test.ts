import { describe, expect, it } from "vitest";
import { builtInSummary, classify, recommendPriority, repeatedQuestions, similarTickets } from "../lib/insight-rules.ts";

describe("ticket insights (built-in)", () => {
  it("classifies common tickets", () => {
    expect(classify("My card was charged twice for the annual plan")).toBe("billing");
    expect(classify("I reset my password and now my account is locked")).toBe("account");
    expect(classify("Bookings stopped syncing to Google Calendar")).toBe("integration");
    expect(classify("Export to CSV is missing the date column")).toBe("bug");
    expect(classify("Any plans for a dark mode?")).toBe("feature-request");
    expect(classify("How do I add a second admin?")).toBe("account");
    expect(classify("Lovely weather")).toBe("other");
  });

  it("recommends priority and says why", () => {
    const u = recommendPriority("The account is locked. Our whole team is blocked.");
    expect(u.priority).toBe("urgent");
    expect(u.reason).toContain("whole team");
    expect(recommendPriority("We get HTTP 429 errors").priority).toBe("high");
    expect(recommendPriority("Any plans for a dark mode in the app?").priority).toBe("low");
    expect(recommendPriority("Can you update our address on file").priority).toBe("normal");
  });

  it("summarises the question and where it stands", () => {
    expect(builtInSummary("Login", [{ kind: "customer", author_name: "Ann", body: "I can't log in. Please help!" }])).toBe("I can't log in. No reply yet.");
    const s = builtInSummary("Login", [
      { kind: "customer", author_name: "Ann", body: "I can't log in. Please help!" },
      { kind: "event", author_name: "Bo", body: "changed status" },
      { kind: "reply", author_name: "Bo", body: "Hi Ann, I've unlocked it. Try again." },
    ]);
    expect(s).toBe("I can't log in. Latest — Bo replied: Hi Ann, I've unlocked it.");
  });

  const tickets = [
    { number: 1, subject: "Account locked after password reset", status: "open", first_body: "The sign-in page says my account is locked." },
    { number: 2, subject: "Can't log in after password reset", status: "open", first_body: "Reset my password, now the account is locked." },
    { number: 3, subject: "Date column empty when exporting to CSV", status: "open", first_body: "Every export has an empty date column." },
    { number: 4, subject: "Export to CSV is missing the date column", status: "open", first_body: "Date column is empty in the CSV export." },
    { number: 5, subject: "Request: dark mode", status: "open", first_body: "Any plans for dark mode?" },
  ];

  it("finds similar tickets but not unrelated ones", () => {
    expect(similarTickets(tickets[0]!, tickets).map((t) => t.number)).toEqual([2]);
    expect(similarTickets(tickets[4]!, tickets)).toEqual([]);
  });

  it("groups repeated questions and checks if an article covers them", () => {
    const articles = [{ slug: "unlock", title: "Unlock your account after a password reset", body: "Your account is locked for 15 minutes after too many tries.", category: "Account" }];
    const groups = repeatedQuestions(tickets, articles);
    expect(groups).toHaveLength(2);
    const login = groups.find((g) => g.tickets.some((t) => t.number === 1))!;
    const csv = groups.find((g) => g.tickets.some((t) => t.number === 3))!;
    expect(login.article?.slug).toBe("unlock");
    expect(csv.article).toBeNull();
    expect(csv.words).toContain("column");
  });
});
