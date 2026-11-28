import "server-only";
import { isFeatureName } from "./ai-cost.ts";
import type { Session } from "./auth.ts";
import { sql } from "./db.ts";
import { allow } from "./limit.ts";
import { track } from "./usage.ts";

export type AiSourceName = "ai" | "built-in";

/**
 * Thumbs up/down on one AI output (G2c). `ref` names the output inside the workspace (e.g. a ticket id).
 * Rating the same way again clears it. Viewers may rate too: it changes nothing in the workspace's data.
 */
export async function rateAi(app: string, s: Session, input: { feature: unknown; ref: unknown; source: unknown; rating: unknown }) {
  const ref = typeof input.ref === "string" ? input.ref.trim() : "";
  const rating = Number(input.rating);
  if (!isFeatureName(input.feature) || !ref || ref.length > 120 || (input.source !== "ai" && input.source !== "built-in") || ![-1, 0, 1].includes(rating)) {
    return { error: "That rating could not be saved." };
  }
  if (!allow(`rate:${s.userId}`, 120, 60 * 60_000)) return { error: "Too many ratings for now. Please try again later." };
  const db = sql();
  if (rating === 0) {
    await db`delete from core_ai_ratings where user_id = ${s.userId} and feature = ${input.feature} and ref = ${ref} and workspace_id = ${s.workspaceId}`;
  } else {
    await db`insert into core_ai_ratings (app, workspace_id, user_id, feature, ref, source, rating)
      values (${app}, ${s.workspaceId}, ${s.userId}, ${input.feature}, ${ref}, ${input.source}, ${rating})
      on conflict (user_id, feature, ref) do update set rating = excluded.rating, source = excluded.source, created_at = now()`;
    await track(app, rating > 0 ? "ai_rated_up" : "ai_rated_down", "");
  }
  return { ok: true as const, rating };
}

/** The signed-in person's ratings for some outputs: "feature:ref" → 1 | -1. */
export async function myRatings(s: Session, feature: string, refs: string[]): Promise<Record<string, number>> {
  if (!refs.length) return {};
  const rows = await sql()<{ ref: string; rating: number }[]>`
    select ref, rating from core_ai_ratings where user_id = ${s.userId} and workspace_id = ${s.workspaceId} and feature = ${feature} and ref = any(${refs})`;
  return Object.fromEntries(rows.map((r) => [`${feature}:${r.ref}`, r.rating]));
}

export type AiUsageSummary = {
  days: number;
  calls: number; ok: number; failed: number; limited: number; off: number;
  inputTokens: number; outputTokens: number; costMicros: number; unpricedCalls: number;
  byFeature: { feature: string; calls: number; costMicros: number; up: number; down: number }[];
  ratings: { up: number; down: number; aiUp: number; aiDown: number; builtUp: number; builtDown: number };
};

/** What the owner sees on the Account page: Claude calls, tokens, estimated cost and ratings for this workspace. */
export async function aiUsageSummary(workspaceId: string, days = 30): Promise<AiUsageSummary> {
  const db = sql();
  const [t] = await db<{ calls: number; ok: number; failed: number; limited: number; off: number; input: number; output: number; cost: number; unpriced: number }[]>`
    select count(*)::int as calls,
      count(*) filter (where outcome = 'ok')::int as ok, count(*) filter (where outcome = 'error')::int as failed,
      count(*) filter (where outcome = 'limit')::int as limited, count(*) filter (where outcome = 'off')::int as off,
      coalesce(sum(input_tokens), 0)::int as input, coalesce(sum(output_tokens), 0)::int as output,
      coalesce(sum(cost_micros), 0)::bigint::float8 as cost,
      count(*) filter (where cost_micros is null and input_tokens + output_tokens > 0)::int as unpriced
    from core_ai_usage where workspace_id = ${workspaceId} and created_at > now() - make_interval(days => ${days})`;
  const usage = await db<{ feature: string; calls: number; cost: number }[]>`
    select feature, count(*)::int as calls, coalesce(sum(cost_micros), 0)::float8 as cost from core_ai_usage
    where workspace_id = ${workspaceId} and created_at > now() - make_interval(days => ${days}) group by feature`;
  const rates = await db<{ feature: string; source: string; up: number; down: number }[]>`
    select feature, source, count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
    from core_ai_ratings where workspace_id = ${workspaceId} and created_at > now() - make_interval(days => ${days}) group by feature, source`;
  const features = new Map<string, { feature: string; calls: number; costMicros: number; up: number; down: number }>();
  const get = (f: string) => features.get(f) ?? features.set(f, { feature: f, calls: 0, costMicros: 0, up: 0, down: 0 }).get(f)!;
  for (const u of usage) Object.assign(get(u.feature), { calls: u.calls, costMicros: u.cost });
  const ratings = { up: 0, down: 0, aiUp: 0, aiDown: 0, builtUp: 0, builtDown: 0 };
  for (const r of rates) {
    const f = get(r.feature);
    f.up += r.up; f.down += r.down; ratings.up += r.up; ratings.down += r.down;
    if (r.source === "ai") { ratings.aiUp += r.up; ratings.aiDown += r.down; } else { ratings.builtUp += r.up; ratings.builtDown += r.down; }
  }
  return {
    days, calls: t!.calls, ok: t!.ok, failed: t!.failed, limited: t!.limited, off: t!.off,
    inputTokens: t!.input, outputTokens: t!.output, costMicros: t!.cost, unpricedCalls: t!.unpriced,
    byFeature: [...features.values()].sort((a, b) => b.calls - a.calls || b.up + b.down - (a.up + a.down)),
    ratings,
  };
}
