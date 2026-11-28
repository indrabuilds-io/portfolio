import { TREND_LABEL, type Trend } from "@/lib/g10-rules.ts";

/** Weekly units shipped, oldest left; the last (paler) bar is this week so far. Pure SVG. */
export function DemandBars({ series, width = 520, height = 110, label }: { series: number[]; width?: number; height?: number; label: string }) {
  const max = Math.max(1, ...series);
  const gap = 3;
  const w = width / series.length - gap;
  return (
    <svg className="bars" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img"
      aria-label={`${label}: ${series.join(", ")} units per week, oldest first`}>
      {series.map((v, i) => {
        const h = v === 0 ? 1 : Math.max(2, (v / max) * (height - 4));
        return <rect key={i} className={i === series.length - 1 ? "now" : undefined} x={i * (w + gap)} y={height - h} width={w} height={h} rx={2}><title>{v}</title></rect>;
      })}
    </svg>
  );
}

export function TrendBadge({ trend, change }: { trend: Trend; change: number | null }) {
  return <span className={`badge trend-${trend}`}>{TREND_LABEL[trend]}{change !== null && trend !== "steady" ? ` ${change > 0 ? "+" : ""}${change}%` : ""}</span>;
}
