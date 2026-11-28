import type { Status } from "@/lib/money.ts";

const MAP: Record<Status, [string, string]> = {
  draft: ["Draft", ""],
  sent: ["Sent", "badge-info"],
  partial: ["Part paid", "badge-warn"],
  paid: ["Paid", "badge-ok"],
  overdue: ["Overdue", "badge-bad"],
  void: ["Void", ""],
  accepted: ["Accepted", "badge-ok"],
  declined: ["Declined", "badge-bad"],
  expired: ["Expired", ""],
  converted: ["Invoiced", "badge-info"],
  issued: ["Issued", "badge-info"],
};

export function StatusBadge({ status }: { status: Status }) {
  const [label, cls] = MAP[status];
  return <span className={`badge ${cls}`}><span className="dot" /> {label}</span>;
}

export const fmtDate = (d: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function RiskBadge({ level }: { level: "low" | "medium" | "high" }) {
  const [label, cls] = { low: ["Low risk", "badge-ok"], medium: ["Watch", "badge-warn"], high: ["High risk", "badge-bad"] }[level];
  return <span className={`badge ${cls}`}>{label}</span>;
}
