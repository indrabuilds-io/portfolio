import "server-only";
import type { Session } from "./auth.ts";
import { sql } from "./db.ts";
import { log } from "./log.ts";
import { visitsToMark, type OnboardingStep } from "./onboarding-types.ts";
import { track } from "./usage.ts";

export type OnboardingView =
  | { state: "hidden"; reason: "skipped" | "complete" }
  | { state: "open"; steps: (OnboardingStep & { done: boolean })[]; done: number };

async function marks(app: string, s: Session) {
  const rows = await sql()<{ step: string }[]>`
    select step from core_onboarding where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and app = ${app}`;
  return new Set(rows.map((r) => r.step));
}

/** What the home screen shows: the checklist with each step's state, or nothing once skipped or finished. */
export async function onboardingView(app: string, s: Session, steps: OnboardingStep[]): Promise<OnboardingView> {
  const m = await marks(app, s);
  if (m.has("__skipped")) return { state: "hidden", reason: "skipped" };
  if (m.has("__done")) return { state: "hidden", reason: "complete" };
  const out: (OnboardingStep & { done: boolean })[] = [];
  for (const st of steps) {
    let done = m.has(st.id);
    if (!done && st.check) {
      try {
        const [row] = (await sql().unsafe(st.check, [s.workspaceId])) as unknown as { done: boolean }[];
        done = !!row?.done;
      } catch (e) {
        log("error", app, "onboarding_check_failed", { step: st.id, error: String(e) });
      }
    }
    out.push({ ...st, done });
  }
  const done = out.filter((x) => x.done).length;
  if (done === out.length) {
    // Finished: remember it so the card does not come back, and count it (anonymously).
    await sql()`insert into core_onboarding (user_id, workspace_id, app, step) values (${s.userId}, ${s.workspaceId}, ${app}, '__done') on conflict do nothing`;
    await track(app, "onboarding_done", "/app");
    return { state: "hidden", reason: "complete" };
  }
  return { state: "open", steps: out, done };
}

/** Called with each page view: marks "visit" steps whose screen was opened. Never throws. */
export async function markVisit(app: string, s: Session, steps: OnboardingStep[], path: unknown) {
  if (!steps.some((x) => x.visit)) return;
  try {
    const todo = visitsToMark(steps, path, await marks(app, s));
    for (const id of todo) {
      await sql()`insert into core_onboarding (user_id, workspace_id, app, step) values (${s.userId}, ${s.workspaceId}, ${app}, ${id}) on conflict do nothing`;
    }
  } catch (e) {
    log("warn", app, "onboarding_visit_failed", { error: String(e) });
  }
}

export async function skipOnboarding(app: string, s: Session) {
  await sql()`insert into core_onboarding (user_id, workspace_id, app, step) values (${s.userId}, ${s.workspaceId}, ${app}, '__skipped') on conflict do nothing`;
  await track(app, "onboarding_skipped", "/app");
}

/** From the Help page: bring the checklist back (steps already done stay done). */
export async function showOnboardingAgain(app: string, s: Session) {
  await sql()`delete from core_onboarding where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and app = ${app} and step in ('__skipped', '__done')`;
}

/** For the Help page: did this person skip the checklist? */
export async function onboardingSkipped(app: string, s: Session) {
  return (await marks(app, s)).has("__skipped");
}
