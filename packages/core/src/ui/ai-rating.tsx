"use client";

import { useState, useTransition } from "react";
import { Icon } from "./icons.tsx";

export type RateInput = { feature: string; ref: string; source: "ai" | "built-in"; rating: number };
export type RateAction = (input: RateInput) => Promise<{ ok?: boolean; rating?: number; error?: string }>;

/**
 * Thumbs up/down under an AI output (G2c). Click again to clear. The owner sees the totals on the Account page,
 * split by Claude vs the built-in method, so it shows which one people actually find useful.
 */
export function AiRating({ feature, refId, source, initial = 0, action, label = "Was this helpful?" }: {
  feature: string; refId: string; source: "ai" | "built-in"; initial?: number; action: RateAction; label?: string;
}) {
  const [rating, setRating] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  function rate(v: 1 | -1) {
    const next = rating === v ? 0 : v;
    const before = rating;
    setRating(next);
    start(async () => {
      const r = await action({ feature, ref: refId, source, rating: next }).catch(() => ({ error: "Could not save your rating." }));
      if (r.error) { setRating(before); setMsg(r.error); }
      else setMsg(next === 0 ? "Rating removed." : "Thanks for the feedback.");
    });
  }
  return (
    <div className="ai-rate" role="group" aria-label={`Rate this ${source === "ai" ? "AI" : "built-in"} suggestion`}>
      <span className="faint">{label}</span>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={rating === 1} aria-label="Helpful" title="Helpful" disabled={pending} onClick={() => rate(1)}>
        <Icon name="thumbUp" size={15} />
      </button>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={rating === -1} aria-label="Not helpful" title="Not helpful" disabled={pending} onClick={() => rate(-1)}>
        <Icon name="thumbDown" size={15} />
      </button>
      <span className="faint ai-rate-msg" aria-live="polite">{msg}</span>
    </div>
  );
}
