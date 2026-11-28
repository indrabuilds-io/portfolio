import { describe, expect, it } from "vitest";
import type { Field } from "../lib/fields.ts";
import { applyMove, checkRoute, describeRoute, movesFor, parseTags, routeResponse, type Route } from "../lib/g14b-rules.ts";

const fields: Field[] = [
  { id: "type", type: "choice", label: "Request type", help: "", required: true, options: ["Refund", "Question"] },
  { id: "amount", type: "number", label: "Amount", help: "", required: false, options: [] },
  { id: "urgent", type: "yesno", label: "Urgent?", help: "", required: false, options: [] },
];

describe("status pipeline", () => {
  it("offers only the steps that fit", () => {
    expect(movesFor("new")).toEqual(["review", "done"]);
    expect(movesFor("in_review")).toEqual(["approve", "reject"]);
    expect(movesFor("done")).toEqual(["reopen"]);
  });
  it("only the assigned approver or a manager decides; rejecting needs a reason; nobody approves their own", () => {
    const base = { status: "in_review" as const, move: "approve", role: "member", userId: "u1", assigneeId: "u2", note: "" };
    expect(applyMove(base)).toMatchObject({ error: expect.stringContaining("assigned approver") });
    expect(applyMove({ ...base, assigneeId: "u1" })).toEqual({ to: "approved" });
    expect(applyMove({ ...base, role: "admin" })).toEqual({ to: "approved" });
    expect(applyMove({ ...base, role: "owner", move: "reject" })).toMatchObject({ error: expect.stringContaining("reason") });
    expect(applyMove({ ...base, role: "owner", move: "reject", note: "Over budget" })).toEqual({ to: "rejected" });
    expect(applyMove({ ...base, role: "owner", submittedBy: "u1" })).toMatchObject({ error: expect.stringContaining("yourself") });
    expect(applyMove({ ...base, status: "new" })).toMatchObject({ error: expect.stringContaining("cannot be moved") });
  });
});

describe("tags", () => {
  it("cleans and limits", () => {
    expect(parseTags("VIP, follow up ,vip, ")).toEqual(["vip", "follow-up"]);
    expect(parseTags(Array.from({ length: 11 }, (_, i) => `t${i}`).join(","))).toMatchObject({ error: expect.any(String) });
  });
});

describe("routing rules", () => {
  it("checks a rule against the questions and the team", () => {
    expect(checkRoute({ field: "type", op: "is", value: "Refund", assignTo: "u2", tag: "Refunds", approval: true }, fields, ["u2"]))
      .toEqual({ route: { when: { field: "type", op: "is", value: "Refund" }, assignTo: "u2", tag: "refunds", approval: true } });
    expect(checkRoute({ field: "type", op: "is", value: "Other", assignTo: "", tag: "x", approval: false }, fields, [])).toMatchObject({ error: expect.stringContaining("options") });
    expect(checkRoute({ field: "amount", op: "gte", value: "abc", assignTo: "", tag: "x", approval: false }, fields, [])).toMatchObject({ error: expect.stringContaining("number") });
    expect(checkRoute({ field: "urgent", op: "is", value: "Yes", assignTo: "stranger", tag: "", approval: false }, fields, ["u2"])).toMatchObject({ error: expect.stringContaining("not in this workspace") });
    expect(checkRoute({ field: "urgent", op: "is", value: "Yes", assignTo: "", tag: "", approval: false }, fields, [])).toMatchObject({ error: expect.stringContaining("what the rule does") });
  });
  it("routes a new response: all tags, first assignee, approval if any rule asks", () => {
    const routes: Route[] = [
      { id: "r1", when: { field: "type", op: "is", value: "Refund" }, assignTo: "u2", tag: "refunds", approval: false },
      { id: "r2", when: { field: "amount", op: "gte", value: "500" }, assignTo: "u3", tag: "large", approval: true },
      { id: "r3", when: { field: "urgent", op: "is", value: "Yes" }, assignTo: null, tag: "urgent", approval: false },
    ];
    expect(routeResponse(routes, { type: "Refund", amount: 800 })).toEqual({ matched: ["r1", "r2"], assignTo: "u2", tags: ["refunds", "large"], status: "in_review" });
    expect(routeResponse(routes, { type: "Question" })).toEqual({ matched: [], assignTo: null, tags: [], status: "new" });
    expect(describeRoute(routes[1]!, fields, new Map([["u3", "Sam"]]))).toBe("When “Amount” is at least 500: assign to Sam, tag “large”, ask for approval");
  });
});
