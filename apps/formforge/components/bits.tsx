import type { FormStatus } from "@/lib/schema.ts";

export function StatusBadge({ status }: { status: FormStatus }) {
  if (status === "published") return <span className="badge badge-ok"><span className="dot live-dot" /> Live</span>;
  if (status === "closed") return <span className="badge"><span className="dot" /> Closed</span>;
  return <span className="badge badge-warn"><span className="dot" /> Draft</span>;
}

/** Answers ÷ views, e.g. "21%". */
export function rate(answers: number, views: number) {
  if (!views) return "—";
  return `${Math.min(100, Math.round((answers / views) * 100))}%`;
}

export function ago(d: Date | string) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
