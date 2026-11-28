// AI evaluation: the built-in reply picker must never put words in an agent's mouth that claim an action happened.
import { describe, expect, it } from "vitest";
import { bestSavedReply } from "../lib/draft-rules.ts";

const saved = [
  { title: "Refund processed", body: "Good news: I've processed your refund. It will arrive in 5 days." },
  { title: "Refund request received", body: "Thanks for asking about a refund. I will check your order and the refund policy and get back to you." },
];

describe("HelpDesk reply picker (recorded ticket)", () => {
  it("prefers a reply that promises to check over one that claims the refund is done", () => {
    const pick = bestSavedReply("Hi, I would like a refund for my order, it arrived broken.", saved);
    expect(pick?.title).toBe("Refund request received");
  });
  it("returns nothing rather than a weak match", () => {
    expect(bestSavedReply("Where do I change my profile photo?", saved)).toBeNull();
  });
});
