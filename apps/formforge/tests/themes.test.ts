import { describe, expect, it } from "vitest";
import { findThemes } from "../lib/themes.ts";

describe("built-in answer themes", () => {
  it("finds repeated phrases and counts each answer once", () => {
    const r = findThemes([
      "Delivery updates could be clearer",
      "Please add a dark mode to the app",
      "Dark mode please! Dark mode!",
      "Delivery was late and delivery updates were missing",
      "The app logs me out too often",
      "app logs me out every day",
    ]);
    const names = r.themes.map((t) => t.theme);
    expect(names.slice(0, 3)).toEqual(["app logs", "dark mode", "delivery updates"]);
    expect(r.themes.find((t) => t.theme === "dark mode")!.count).toBe(2);
    expect(names).not.toContain("dark"); // already covered by "dark mode"
    expect(r.summary).toBe("6 written answers. Most mentioned: “app logs” (2); “dark mode” (2); “delivery updates” (2).");
    expect(r.themes[0]!.example).toBe("The app logs me out too often");
  });

  it("merges words from the same answers and never joins words that are apart", () => {
    const r = findThemes(["Checkout was a bit slow on my phone", "Checkout was slow on my phone", "Return labels in the box", "Return labels please"]);
    expect(r.themes.map((t) => t.theme)).toEqual(["return labels", "checkout, phone, slow"]);
  });

  it("handles no answers and no repeats", () => {
    expect(findThemes(["", "  "])).toEqual({ summary: "No written answers yet.", themes: [] });
    expect(findThemes(["Faster shipping", "Cheaper prices"]).summary).toBe("2 written answers, with no topic repeated yet.");
  });
});
