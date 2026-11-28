/** Workspace roles and the rules for changing them. Pure, unit tested. */
export const ROLES = ["owner", "admin", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const INVITE_ROLES = ["admin", "member", "viewer"] as const;

export const ROLE_TEXT: Record<Role, string> = {
  owner: "Everything, including the team and deleting the workspace",
  admin: "Everything, including inviting and removing teammates",
  member: "Can view and change work, cannot manage the team",
  viewer: "Can view everything, cannot change anything",
};

export const canEdit = (r: string) => r === "owner" || r === "admin" || r === "member";
export const canManage = (r: string) => r === "owner" || r === "admin";
export const isRole = (r: string): r is Role => (ROLES as readonly string[]).includes(r);

/**
 * Can `actor` give `target` the role `next`? Only owners and admins manage the team; only an owner can make or
 * unmake an owner; the last owner can never be demoted or removed (next = null means "remove").
 */
export function teamChange(a: { actor: string; actorIsTarget: boolean; target: string; next: Role | null; owners: number }): string | null {
  if (!canManage(a.actor)) return "Only owners and admins can change the team.";
  if ((a.target === "owner" || a.next === "owner") && a.actor !== "owner") return "Only an owner can add or change an owner.";
  if (a.target === "owner" && a.next !== "owner" && a.owners <= 1) return "A workspace needs at least one owner. Make someone else owner first.";
  if (a.actorIsTarget && a.next === null) return "You cannot remove yourself here. Use “Delete my account” or ask another owner.";
  return null;
}
