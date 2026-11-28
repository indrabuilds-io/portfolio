/**
 * G14b rules (pure, unit tested): routing rules for new responses, the response status pipeline with approvals,
 * and tags on single responses.
 */
import { conditionMet, OPS, opsFor, type Answers, type Condition, type Field, type Op } from "./fields.ts";

// ---------- Status pipeline ----------

export const R_STATUSES = ["new", "in_review", "approved", "rejected", "done"] as const;
export type RStatus = (typeof R_STATUSES)[number];
export const R_LABEL: Record<RStatus, string> = { new: "New", in_review: "Needs approval", approved: "Approved", rejected: "Rejected", done: "Done" };
export const isRStatus = (v: unknown): v is RStatus => R_STATUSES.includes(v as RStatus);

export type RMove = "review" | "approve" | "reject" | "done" | "reopen";
export const MOVE_LABEL: Record<RMove, string> = { review: "Send for approval", approve: "Approve", reject: "Reject", done: "Mark done", reopen: "Reopen" };
const NEXT: Record<RMove, { from: RStatus[]; to: RStatus }> = {
  review: { from: ["new"], to: "in_review" },
  approve: { from: ["in_review"], to: "approved" },
  reject: { from: ["in_review"], to: "rejected" },
  done: { from: ["new", "approved", "rejected"], to: "done" },
  reopen: { from: ["approved", "rejected", "done"], to: "new" },
};

export function movesFor(s: RStatus): RMove[] {
  return (Object.keys(NEXT) as RMove[]).filter((m) => NEXT[m].from.includes(s));
}

/**
 * One step of the pipeline. Approving or rejecting is a decision: only an owner/admin or the person the response is
 * assigned to may make it, a reason is required to reject, and nobody approves a response they sent themselves.
 */
export function applyMove(i: { status: RStatus; move: string; role: string; userId: string; assigneeId: string | null; note: string; submittedBy?: string | null }):
  { to: RStatus } | { error: string } {
  const m = i.move as RMove;
  if (!(m in NEXT)) return { error: "Unknown step." };
  if (!NEXT[m].from.includes(i.status)) return { error: `A response that is “${R_LABEL[i.status]}” cannot be moved that way.` };
  if (m === "approve" || m === "reject") {
    const manager = i.role === "owner" || i.role === "admin";
    if (!manager && i.assigneeId !== i.userId) return { error: "Only the assigned approver, an owner or an admin can decide this." };
    if (i.submittedBy && i.submittedBy === i.userId) return { error: "You cannot approve or reject a response you sent yourself." };
    if (m === "reject" && i.note.trim().length < 3) return { error: "Please give a short reason for rejecting." };
  }
  return { to: NEXT[m].to };
}

// ---------- Tags ----------

export const MAX_TAGS = 10;
/** "VIP, follow up ,vip" → ["vip", "follow-up"]: lower case, spaces to dashes, no repeats. */
export function parseTags(input: string): string[] | { error: string } {
  const tags = [...new Set(input.split(",").map((t) => t.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")).filter(Boolean))];
  if (tags.length > MAX_TAGS) return { error: `Up to ${MAX_TAGS} tags per response.` };
  if (tags.some((t) => t.length > 24)) return { error: "Keep each tag under 24 characters." };
  return tags;
}

// ---------- Routing rules ----------

export type Route = { id: string; when: Condition; assignTo: string | null; tag: string; approval: boolean };

/** Checks a rule against the form's questions and the team. Returns a clean rule or the problem. */
export function checkRoute(raw: { field: string; op: string; value: string; assignTo: string; tag: string; approval: boolean }, fields: Field[], members: string[]):
  { route: Omit<Route, "id"> } | { error: string } {
  const src = fields.find((f) => f.id === raw.field && f.type !== "page");
  if (!src) return { error: "Choose the question the rule looks at." };
  if (!OPS.includes(raw.op as Op) || !opsFor(src.type).includes(raw.op as Op)) return { error: `That condition does not fit “${src.label}”.` };
  const op = raw.op as Op;
  let value = raw.value.trim().slice(0, 100);
  if (op === "answered" || op === "empty") value = "";
  else if (op === "gte" || op === "lte") { if (!Number.isFinite(Number(value)) || value === "") return { error: "The rule needs a number." }; }
  else {
    const opts = src.type === "yesno" ? ["Yes", "No"] : src.options;
    if (!opts.includes(value)) return { error: `Choose one of the options of “${src.label}”.` };
  }
  const assignTo = raw.assignTo || null;
  if (assignTo && !members.includes(assignTo)) return { error: "That person is not in this workspace." };
  const tag = raw.tag.trim() ? parseTags(raw.tag) : [];
  if (!Array.isArray(tag)) return { error: tag.error };
  if (tag.length > 1) return { error: "A rule adds one tag." };
  if (!assignTo && !tag.length && !raw.approval) return { error: "Choose what the rule does: assign, tag, or ask for approval." };
  return { route: { when: { field: src.id, op, value }, assignTo, tag: tag[0] ?? "", approval: !!raw.approval } };
}

/**
 * What happens to a new response: every matching rule adds its tag; the first matching rule with a person assigns it;
 * any matching rule that asks for approval puts it in "Needs approval". Rules about hidden questions do not match
 * (hidden answers are never saved).
 */
export function routeResponse(routes: Route[], answers: Answers) {
  const matched = routes.filter((r) => conditionMet(r.when, answers));
  return {
    matched: matched.map((r) => r.id),
    assignTo: matched.find((r) => r.assignTo)?.assignTo ?? null,
    tags: [...new Set(matched.map((r) => r.tag).filter(Boolean))],
    status: (matched.some((r) => r.approval) ? "in_review" : "new") as RStatus,
  };
}

export function describeRoute(r: Route, fields: Field[], names: Map<string, string>) {
  const src = fields.find((f) => f.id === r.when.field);
  const opText = { is: "is", is_not: "is not", includes: "includes", gte: "is at least", lte: "is at most", answered: "is answered", empty: "is not answered" }[r.when.op];
  const then = [r.assignTo && `assign to ${names.get(r.assignTo) ?? "a former member"}`, r.tag && `tag “${r.tag}”`, r.approval && "ask for approval"].filter(Boolean).join(", ");
  return `When “${src?.label ?? "a removed question"}” ${opText}${r.when.value ? ` ${r.when.value}` : ""}: ${then}`;
}
