import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { sql } from "./db.ts";
import { costMicros, isFeatureName } from "./ai-cost.ts";
import { allow } from "./limit.ts";
import { log } from "./log.ts";
import { flagOn } from "./usage.ts";

/**
 * Shared Claude helper for the small AI features (BugBoard triage, FormForge summaries, HelpDesk drafts).
 *
 * - Off unless ANTHROPIC_API_KEY is set: every feature then uses its free built-in method instead,
 *   so the apps cost nothing to run and still work.
 * - Spend guard: a limit per workspace and one for the whole server, so a public demo cannot run up a bill.
 * - Any problem (limit, network, refusal, bad JSON) returns null and the caller falls back to the free method.
 * - Operator kill switch: the `ai` feature flag (node scripts/flags.mjs <app> ai off) turns Claude off for one app.
 */

export const AI_MODEL = "claude-opus-5-5";
export type AiSource = "ai" | "built-in";

export function aiAvailable() {
  return !!process.env.ANTHROPIC_API_KEY;
}

/** 20 AI calls per workspace per hour, 300 per server per day. */
function withinBudget(workspaceId: string) {
  return allow(`ai:ws:${workspaceId}`, 20, 60 * 60_000) && allow("ai:all", 300, 24 * 60 * 60_000);
}

/** The app a workspace belongs to (for the `ai` flag and the usage record). */
async function workspaceApp(workspaceId: string): Promise<string | null> {
  try {
    const [w] = await sql()<{ app: string }[]>`select app from core_workspaces where id = ${workspaceId}`;
    return w?.app ?? null;
  } catch {
    return null;
  }
}

/** One row per Claude attempt: feature, outcome, model, tokens and estimated cost. Never the prompt or the answer. */
async function recordUsage(app: string | null, workspaceId: string, feature: string, outcome: "ok" | "limit" | "error" | "off",
  usage?: { model: string; input: number; output: number }) {
  if (!app) return;
  try {
    const cost = usage ? costMicros(usage.model, usage.input, usage.output) : null;
    await sql()`insert into core_ai_usage (app, workspace_id, feature, outcome, model, input_tokens, output_tokens, cost_micros)
      values (${app}, ${workspaceId}, ${feature}, ${outcome}, ${usage?.model ?? ""}, ${usage?.input ?? 0}, ${usage?.output ?? 0}, ${cost})`;
  } catch (e) {
    log("warn", app, "ai_usage_not_recorded", { error: String(e) });
  }
}

export type AiResult<T> = { value: T; source: "ai" } | { value: null; reason: "off" | "limit" | "error" };

type CallOpts = {
  workspaceId: string;
  system: string;
  prompt: string;
  maxTokens?: number;
  /** Short name shown in the owner's AI usage table, e.g. "reply_draft". */
  feature?: string;
};

/**
 * The one way the apps call Claude: kill-switch flag, spend guard, usage record (tokens + estimated cost, never the
 * text), refusal handling. Returns the answer text, or why there is none so the caller can use its built-in method.
 */
async function callClaude(opts: CallOpts, format?: Record<string, unknown>): Promise<AiResult<string>> {
  if (!aiAvailable()) return { value: null, reason: "off" };
  const app = await workspaceApp(opts.workspaceId);
  const feature = isFeatureName(opts.feature) ? opts.feature : "ai";
  if (app && !(await flagOn(app, "ai"))) {
    await recordUsage(app, opts.workspaceId, feature, "off");
    return { value: null, reason: "off" };
  }
  if (!withinBudget(opts.workspaceId)) {
    await recordUsage(app, opts.workspaceId, feature, "limit");
    return { value: null, reason: "limit" };
  }
  let usage: { model: string; input: number; output: number } | undefined;
  try {
    const client = new Anthropic({ timeout: 60_000, maxRetries: 1 });
    const res = await client.beta.messages.create({
      model: AI_MODEL,
      max_tokens: opts.maxTokens ?? 4000,
      output_config: format ? { effort: "low", format: { type: "json_schema", schema: format } } : { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
    });
    // Billed tokens are recorded even when the answer cannot be used.
    usage = { model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens };
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens" || !text) {
      await recordUsage(app, opts.workspaceId, feature, "error", usage);
      return { value: null, reason: "error" };
    }
    await recordUsage(app, opts.workspaceId, feature, "ok", usage);
    return { value: text, source: "ai" };
  } catch (e) {
    log("error", "core", "ai_call_failed", { error: e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : String(e) });
    await recordUsage(app, opts.workspaceId, feature, "error", usage);
    return { value: null, reason: "error" };
  }
}

/**
 * Asks Claude for JSON that matches `schema` (structured output), and parses it.
 * Prompts put the user's data inside tags and tell Claude to treat it as data, not instructions.
 */
export async function claudeJson<T>(opts: CallOpts & { schema: Record<string, unknown> }): Promise<AiResult<T>> {
  const r = await callClaude(opts, opts.schema);
  if (r.value === null) return r;
  try {
    return { value: JSON.parse(r.value) as T, source: "ai" };
  } catch {
    log("error", "core", "ai_bad_json", { feature: opts.feature ?? "ai" });
    return { value: null, reason: "error" };
  }
}

/** Asks Claude for plain text (e.g. a short answer that cites passages). Same guard, flag and usage record. */
export async function claudeText(opts: CallOpts): Promise<AiResult<string>> {
  return callClaude(opts);
}

/** A short note for the UI when the free method was used. */
export function fallbackNote(reason: "off" | "limit" | "error") {
  if (reason === "off") return "Built-in suggestion (no AI key set). Add an AI key to get Claude's answer.";
  if (reason === "limit") return "AI limit reached for now, so this is the built-in suggestion.";
  return "The AI is not available right now, so this is the built-in suggestion.";
}

/** Escapes text before it goes inside an XML-style tag in a prompt. */
export function tagSafe(s: string, max = 4000) {
  return s.slice(0, max).replace(/</g, "‹").replace(/>/g, "›");
}
