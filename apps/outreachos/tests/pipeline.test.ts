import { describe, expect, it } from "vitest";
import { dueState, funnel, suggestedFollowUp } from "../lib/pipeline.ts";

describe("pipeline", () => {
  it("suggests a follow-up for each forward move", () => {
    expect(suggestedFollowUp("applied", "Brightwave", "2026-11-24")).toEqual({ text: "Follow up with Brightwave if there is no reply", due: "2026-12-01" });
    expect(suggestedFollowUp("interview", "Orbitly", "2026-11-24")?.due).toBe("2026-11-25");
    expect(suggestedFollowUp("rejected", "X", "2026-11-24")).toBeNull();
  });

  it("knows when a reminder is late, today, soon or later", () => {
    expect(["2026-11-23", "2026-11-24", "2026-11-26", "2026-12-10"].map((d) => dueState(d, "2026-11-24"))).toEqual(["late", "today", "soon", "later"]);
  });

  it("counts the funnel once per job and fills skipped stages", () => {
    const f = funnel([
      { job_id: "a", to_stage: "applied" }, { job_id: "a", to_stage: "interview" }, { job_id: "a", to_stage: "applied" },
      { job_id: "b", to_stage: "applied" },
      { job_id: "c", to_stage: "offer" }, // went straight to an offer
      { job_id: "d", to_stage: "applied" }, { job_id: "d", to_stage: "rejected" },
    ]);
    expect(f).toEqual({ applied: 4, interview: 2, offer: 1, replyRate: 50, offerRate: 50 });
    expect(funnel([]).replyRate).toBeNull();
  });
});
