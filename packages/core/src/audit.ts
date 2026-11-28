import "server-only";
import { sql } from "./db.ts";

/**
 * Shared audit log for account events in every app. Keep details free of personal data:
 * no passwords, no tokens, no message text — just what happened.
 */
export type AuditAction = "sign_up" | "sign_in" | "sign_in_failed" | "sign_out" | "data_export" | "account_deleted"
  | "sign_in_limited" | "member_invited" | "invite_revoked" | "member_joined" | "role_changed" | "member_removed"
  | "workspace_switched" | "password_reset_requested" | "password_reset" | "two_step_on" | "two_step_off" | "two_step_failed";

export async function audit(app: string, e: { action: AuditAction; workspaceId?: string | null; userId?: string | null; detail?: string }) {
  await sql()`insert into core_audit (app, workspace_id, user_id, action, detail)
    values (${app}, ${e.workspaceId ?? null}, ${e.userId ?? null}, ${e.action}, ${(e.detail ?? "").slice(0, 200)})`.catch(() => {});
}

export async function auditFor(app: string, userId: string, limit = 12) {
  const rows = await sql()`select action, detail, created_at from core_audit where app = ${app} and user_id = ${userId}
    order by created_at desc, id desc limit ${limit}`;
  return rows as unknown as { action: AuditAction; detail: string; created_at: Date }[];
}

export const AUDIT_LABEL: Record<AuditAction, string> = {
  sign_up: "Account created", sign_in: "Signed in", sign_in_failed: "Failed sign-in attempt", sign_out: "Signed out",
  data_export: "Downloaded your data", account_deleted: "Account deleted",
  sign_in_limited: "Sign-in paused after too many attempts", member_invited: "Invited a teammate", invite_revoked: "Cancelled an invite",
  member_joined: "Joined a workspace", role_changed: "Changed a teammate's role", member_removed: "Removed a teammate",
  workspace_switched: "Switched workspace", password_reset_requested: "Asked for a password reset", password_reset: "Password changed by reset link",
  two_step_on: "Two-step sign-in turned on", two_step_off: "Two-step sign-in turned off", two_step_failed: "Wrong two-step code",
};
