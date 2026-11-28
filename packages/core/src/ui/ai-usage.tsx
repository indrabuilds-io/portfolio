import type { AiUsageSummary } from "../ai-feedback.ts";
import { formatUsd } from "../ai-cost.ts";

const n = (x: number) => x.toLocaleString("en");
const pct = (up: number, down: number) => (up + down ? `${Math.round((up / (up + down)) * 100)}% helpful` : "no ratings yet");

/** Account page card for owners and admins (G2c): Claude calls, tokens, estimated cost, and what people thought. */
export function AiUsageSection({ data, keySet }: { data: AiUsageSummary; keySet: boolean }) {
  const r = data.ratings;
  return (
    <section className="card card-pad stack" aria-label="AI usage">
      <h2 style={{ fontSize: 16 }}>AI usage (last {data.days} days)</h2>
      {!keySet && <p className="muted" style={{ margin: 0 }}>No Claude key is set, so every AI feature uses its free built-in method and costs nothing. Ratings below still show what people think of it.</p>}
      <dl className="acct-dl ai-usage">
        <dt>Claude calls</dt><dd>{n(data.calls)}{data.calls ? ` (${n(data.ok)} answered, ${n(data.failed)} failed, ${n(data.limited)} over the limit, ${n(data.off)} switched off)` : ""}</dd>
        <dt>Tokens</dt><dd>{n(data.inputTokens)} in · {n(data.outputTokens)} out</dd>
        <dt>Estimated cost</dt><dd>{formatUsd(data.costMicros)}{data.unpricedCalls ? ` + ${n(data.unpricedCalls)} calls not estimated` : ""}</dd>
        <dt>Ratings</dt><dd><span className="nowrap">{n(r.up)} 👍 · {n(r.down)} 👎</span> — <span className="nowrap">Claude: {pct(r.aiUp, r.aiDown)}</span> · <span className="nowrap">built-in: {pct(r.builtUp, r.builtDown)}</span></dd>
      </dl>
      {data.byFeature.length > 0 && (
        <table className="table" aria-label="AI usage by feature">
          <thead><tr><th>Feature</th><th>Claude calls</th><th>Est. cost</th><th>Ratings</th></tr></thead>
          <tbody>
            {data.byFeature.map((f) => (
              <tr key={f.feature}><td>{f.feature.replace(/_/g, " ")}</td><td>{n(f.calls)}</td><td>{formatUsd(f.costMicros)}</td><td className="nowrap">{f.up} 👍 · {f.down} 👎</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
        Cost is an estimate from Anthropic&apos;s list prices for the model that answered; your invoice is the real figure. Limits: 20 Claude calls per
        workspace per hour. Prompts and answers are not stored here — only counts.
      </p>
    </section>
  );
}
