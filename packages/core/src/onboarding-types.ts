/**
 * Getting-started checklist steps (G2d). Each app lists 3 steps in lib/onboarding.ts. A step is done when:
 * - `check`: plain SQL with $1 = workspace id that returns one row with a boolean `done`, or
 * - `visit`: the person opened a screen whose path matches (recorded from the page-view event).
 * packages/core/tests/app-search.test.ts runs every check against the app's real schema.
 */
export type OnboardingStep = { id: string; title: string; text: string; href: string; check?: string; visit?: RegExp };

const IDENT = /^[a-z_][a-z0-9_]*$/;

/**
 * "Done" when the workspace has a row in `table` that the person made, not the demo's sample data:
 * - newer than the workspace and not dated in the future (some sample rows are future-dated, e.g. upcoming bookings), and
 * - not written by the transaction that created the workspace (`xmin`): the sample data is seeded in that same transaction.
 * Editing a sample row does not count either: its date stays old. `extra` is a fixed SQL condition on the row alias `r`
 * written in the app's code (never user input).
 */
export function createdAfterStart(table: string, extra = "", column = "created_at"): string {
  if (!IDENT.test(table) || !IDENT.test(column)) throw new Error(`bad identifier in onboarding check: ${table}.${column}`);
  return `select exists (select 1 from ${table} r join core_workspaces w on w.id = r.workspace_id
    where r.workspace_id = $1 and r.${column} > w.created_at and r.${column} <= now() and r.xmin::text <> w.xmin::text${extra ? ` and ${extra}` : ""}) as done`;
}

/** Step ids are stored; "__" ids are reserved for skipped/done. */
export const isStepId = (x: string) => /^[a-z][a-z0-9_]{1,39}$/.test(x);

/** Steps whose `visit` pattern matches this in-app path and that are not yet marked. */
export function visitsToMark(steps: OnboardingStep[], path: unknown, marked: Set<string>): string[] {
  if (typeof path !== "string" || !path.startsWith("/app")) return [];
  const clean = path.split(/[?#]/)[0]!;
  return steps.filter((s) => s.visit && s.visit.test(clean) && !marked.has(s.id) && isStepId(s.id)).map((s) => s.id);
}
