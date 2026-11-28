import "server-only";
import type { Session } from "./auth.ts";
import { sql } from "./db.ts";
import { allow } from "./limit.ts";
import { track } from "./usage.ts";
import { pathShape } from "./usage-rules.ts";

export const FEEDBACK_KINDS = { idea: "Idea", problem: "Problem", praise: "Something I liked" } as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

/**
 * Saves feedback for the developer (G2b). 5 per person per hour. Demo feedback is kept without user or workspace,
 * so it survives the demo reset and identifies nobody; real accounts can see, export and delete theirs.
 */
export async function sendFeedback(app: string, s: Session, input: { kind: unknown; message: unknown; page: unknown }) {
  const kind = typeof input.kind === "string" && Object.hasOwn(FEEDBACK_KINDS, input.kind) ? (input.kind as FeedbackKind) : null;
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!kind) return { error: "Choose what kind of feedback this is." };
  if (message.length < 5) return { error: "Please write a few words." };
  if (message.length > 2000) return { error: "Please keep it under 2,000 characters." };
  if (!allow(`fb:${s.userId}`, 5, 60 * 60_000)) return { error: "Thanks — that is plenty for one hour. Please try again later." };
  const page = pathShape(input.page);
  await sql()`insert into core_feedback (app, user_id, workspace_id, kind, page, message)
    values (${app}, ${s.isDemo ? null : s.userId}, ${s.isDemo ? null : s.workspaceId}, ${kind}, ${page}, ${message})`;
  await track(app, "feedback_sent", page);
  return { ok: true as const };
}

/** The signed-in person's own feedback (demo feedback is anonymous, so a demo sees none). */
export async function myFeedback(app: string, s: Session) {
  if (s.isDemo) return [];
  return sql()<{ kind: FeedbackKind; message: string; created_at: Date }[]>`
    select kind, message, created_at from core_feedback where app = ${app} and user_id = ${s.userId} order by created_at desc limit 10`;
}
