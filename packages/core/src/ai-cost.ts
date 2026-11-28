/**
 * Estimated cost of one Claude call (G2c), from the model that actually answered (`response.model`: the apps turn on
 * server-side fallback, so a refused request may be answered by another model). Prices are Anthropic first-party
 * list prices in US dollars per million tokens, from the Claude API reference (cached 2026-11-03).
 * A model not listed here is counted but not priced, so the screen says "not estimated" instead of guessing.
 */
export const PRICES_PER_MTOK: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-fable-5-2": { input: 8, output: 40 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** Cost in millionths of a dollar (whole number, so sums stay exact), or null when the model's price is unknown. */
export function costMicros(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = PRICES_PER_MTOK[model];
  if (!p) return null;
  return Math.round(Math.max(0, inputTokens) * p.input + Math.max(0, outputTokens) * p.output);
}

/** "$0.0123" for small amounts, "$1.23" otherwise. */
export function formatUsd(micros: number): string {
  const usd = micros / 1_000_000;
  return `$${usd < 1 && usd > 0 ? usd.toFixed(4) : usd.toFixed(2)}`;
}

/** Feature names must be short identifiers: they are stored and shown, never interpreted. */
export const isFeatureName = (x: unknown): x is string => typeof x === "string" && /^[a-z][a-z_]{1,39}$/.test(x);
