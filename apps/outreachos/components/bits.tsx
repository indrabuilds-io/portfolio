import { Icon } from "@p10/core/ui/icons.tsx";
import type { Remote } from "@/lib/job-parse.ts";

const REMOTE: Record<Remote, [string, string]> = {
  remote: ["Remote", "badge-ok"], hybrid: ["Hybrid", "badge-info"], onsite: ["On-site", "badge-warn"], unknown: ["Not stated", ""],
};

export function RemoteBadge({ remote }: { remote: Remote }) {
  const [label, cls] = REMOTE[remote] ?? REMOTE.unknown;
  return <span className={`badge ${cls}`}><Icon name="home" size={12} /> {label}</span>;
}

export const SENIORITY: Record<string, string> = {
  intern: "Internship", junior: "Junior", mid: "Mid-level", senior: "Senior", lead: "Lead / staff", unknown: "Not stated",
};

export function ago(d: Date | string) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}
