// AI evaluation: recorded triage outputs run through the guard that decides which duplicate links are shown.
import { describe, expect, it } from "vitest";
import { acceptDuplicates } from "../lib/triage-rules.ts";

const candidates = [{ ref: "WEB-4", title: "Checkout button does nothing" }, { ref: "WEB-9", title: "Login loops on Safari" }];

describe("BugBoard AI guard (recorded outputs)", () => {
  it("drops duplicates the model invented and uses our own titles", () => {
    const recorded = [
      { ref: "WEB-4", why: "Same checkout failure." },
      { ref: "WEB-77", why: "Looks similar." },                 // not a candidate: invented
      { ref: "web-9", why: "Case differs" },                    // not an exact candidate ref
    ];
    expect(acceptDuplicates(recorded, candidates)).toEqual([{ ref: "WEB-4", title: "Checkout button does nothing", why: "Same checkout failure." }]);
  });
  it("shows at most three and trims long reasons", () => {
    const many = [...candidates, { ref: "WEB-5", title: "a" }, { ref: "WEB-6", title: "b" }];
    const out = acceptDuplicates(many.map((c) => ({ ref: c.ref, why: "w".repeat(500) })), many);
    expect(out).toHaveLength(3);
    expect(out[0]!.why).toHaveLength(200);
  });
});
