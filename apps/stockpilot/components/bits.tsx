import type { StockStatus } from "@/lib/inventory.ts";

export const money = (c: number) => new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
export const num = (n: number) => new Intl.NumberFormat("en").format(n);

export function StockBadge({ status, onHand }: { status: StockStatus; onHand: number }) {
  if (status === "out") return <span className="badge badge-bad"><span className="dot" /> Out of stock</span>;
  if (status === "low") return <span className="badge badge-warn"><span className="dot" /> Low · {onHand}</span>;
  return <span className="badge badge-ok"><span className="dot" /> In stock</span>;
}

export function OrderStatus({ kind, status }: { kind: "purchase" | "sales"; status: string }) {
  const map: Record<string, [string, string]> = {
    draft: ["Draft", ""],
    open: [kind === "purchase" ? "Ordered" : "To ship", "badge-info"],
    done: [kind === "purchase" ? "Received" : "Shipped", "badge-ok"],
    cancelled: ["Cancelled", "badge-bad"],
  };
  const [label, cls] = map[status] ?? [status, ""];
  return <span className={`badge ${cls}`}>{label}</span>;
}

/** Tiny stock-level line chart from the movement balances (pure SVG). */
export function Sparkline({ points, width = 520, height = 120, color = "var(--accent)" }: { points: number[]; width?: number; height?: number; color?: string }) {
  if (points.length < 2) return null;
  const max = Math.max(1, ...points);
  const step = width / (points.length - 1);
  const xy = points.map((p, i) => [i * step, height - 6 - (p / max) * (height - 12)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label={`Stock went from ${points[0]} to ${points.at(-1)}`}>
      <defs>
        <linearGradient id="spark" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#spark)" />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
