import { describe, expect, it } from "vitest";
import { applyMove, movesFor, parseRef, suggestKey, validKey, type MoveInput } from "../lib/flow.ts";

const base: MoveInput = { status: "new", move: "start", assigneeId: null, actorId: "me", comment: "", bugId: "b1" };
const ok = (i: Partial<MoveInput>) => {
  const r = applyMove({ ...base, ...i });
  if ("error" in r) throw new Error(r.error);
  return r;
};
const err = (i: Partial<MoveInput>) => {
  const r = applyMove({ ...base, ...i });
  if (!("error" in r)) throw new Error(`expected an error, got status ${r.status}`);
  return r.error;
};

describe("resolution flow", () => {
  it("walks the happy path new → in progress → fixed → closed (fixed)", () => {
    expect(ok({ status: "new", move: "start" }).status).toBe("in_progress");
    expect(ok({ status: "in_progress", move: "fixed", assigneeId: "me" }).status).toBe("fixed");
    const closed = ok({ status: "fixed", move: "verify", assigneeId: "me" });
    expect(closed).toMatchObject({ status: "closed", resolution: "fixed" });
  });

  it("starting work assigns the bug to you only when nobody has it", () => {
    expect(ok({ move: "start" }).assigneeId).toBe("me");
    expect(ok({ move: "start", assigneeId: "priya" }).assigneeId).toBe("priya");
  });

  it("refuses moves that skip a step", () => {
    expect(err({ status: "new", move: "fixed" })).toMatch(/cannot/);
    expect(err({ status: "new", move: "verify" })).toMatch(/cannot/);
    expect(err({ status: "in_progress", move: "verify" })).toMatch(/cannot/);
    expect(err({ status: "closed", move: "close", resolution: "wont_fix", comment: "x" })).toMatch(/cannot/);
  });

  it("a bug can never be closed as fixed without the check step", () => {
    expect(err({ status: "in_progress", move: "close", resolution: "fixed", comment: "done" })).toMatch(/verify/);
    expect(err({ status: "new", move: "close", resolution: "fixed", comment: "done" })).toMatch(/verify/);
  });

  it("reopening needs a reason and puts the bug back in progress", () => {
    expect(err({ status: "fixed", move: "reopen", assigneeId: "priya" })).toMatch(/why/);
    expect(err({ status: "fixed", move: "reopen", comment: "   " })).toMatch(/why/);
    const r = ok({ status: "fixed", move: "reopen", assigneeId: "priya", comment: "Still broken on Safari" });
    expect(r).toMatchObject({ status: "in_progress", assigneeId: "priya", resolution: null });
    expect(r.text).toMatch(/fix did not work/);
    expect(ok({ status: "closed", move: "reopen", comment: "Came back" }).assigneeId).toBe("me");
  });

  it("closing as won't fix or can't reproduce needs a comment", () => {
    expect(err({ status: "new", move: "close", resolution: "wont_fix" })).toMatch(/comment/);
    expect(ok({ status: "new", move: "close", resolution: "cannot_reproduce", comment: "Works on all browsers we tried" }))
      .toMatchObject({ status: "closed", resolution: "cannot_reproduce" });
  });

  it("duplicates must point at another bug, not themselves", () => {
    expect(err({ move: "close", resolution: "duplicate" })).toMatch(/duplicates/);
    expect(err({ move: "close", resolution: "duplicate", duplicateOf: "b1" })).toMatch(/itself/);
    expect(ok({ move: "close", resolution: "duplicate", duplicateOf: "b2" })).toMatchObject({ status: "closed", duplicateOf: "b2" });
  });

  it("refuses an unknown close reason", () => {
    expect(err({ move: "close", resolution: "deleted", comment: "x" })).toMatch(/Choose/);
  });

  it("shows the right buttons for each status", () => {
    expect(movesFor("new")).toEqual(["start", "close"]);
    expect(movesFor("in_progress")).toEqual(["fixed", "close"]);
    expect(movesFor("fixed")).toEqual(["verify", "reopen"]);
    expect(movesFor("closed")).toEqual(["reopen"]);
  });
});

describe("bug references and project keys", () => {
  it("reads WEB-12 in the ways people type it", () => {
    for (const s of ["WEB-12", "web-12", "#WEB-12", "WEB 12", " web12 "]) expect(parseRef(s)).toEqual({ key: "WEB", number: 12 });
    for (const s of ["12", "WEB-", "-12", "W-1", "web-12; drop table", "TOOLONGKEY-1"]) expect(parseRef(s)).toBeNull();
  });

  it("checks and suggests project keys", () => {
    expect(validKey("WEB")).toBe(true);
    expect(validKey("A1")).toBe(true);
    expect(validKey("1AB")).toBe(false);
    expect(validKey("W")).toBe(false);
    expect(validKey("web")).toBe(false);
    expect(suggestKey("Mobile app")).toBe("MA");
    expect(suggestKey("Website")).toBe("WEB");
    expect(suggestKey("Admin dashboard v2")).toBe("ADV");
    expect(suggestKey("!!")).toBe("BUG");
  });
});
