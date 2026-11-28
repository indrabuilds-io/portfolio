import { Icon } from "@p10/core/ui/icons.tsx";
import { PRIORITY_LABEL, RESOLUTION_LABEL, STATUS_LABEL, type Priority, type Resolution, type Status } from "@/lib/flow.ts";

const STATUS_TONE: Record<Status, string> = { new: "badge-info", in_progress: "badge-progress", fixed: "badge-warn", closed: "" };

export function StatusBadge({ status, resolution }: { status: Status; resolution?: Resolution | null }) {
  if (status === "closed") {
    const r = resolution ?? "fixed";
    return (
      <span className={`badge ${r === "fixed" ? "badge-ok" : ""}`}>
        {r === "fixed" ? <Icon name="check" size={12} /> : <span className="dot" />} {RESOLUTION_LABEL[r]}
      </span>
    );
  }
  return <span className={`badge ${STATUS_TONE[status]}`}><span className="dot" /> {STATUS_LABEL[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`prio prio-${priority}`} title={`${PRIORITY_LABEL[priority]} priority`}>
      <span className="prio-bars" aria-hidden="true"><i /><i /><i /></span>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function RefTag({ k, n, color }: { k: string; n: number; color: string }) {
  return <span className="ref" style={{ ["--c" as string]: color }}>{k}-{n}</span>;
}

export function ago(d: Date | string) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

export function Avatar({ name, size = 26 }: { name: string | null; size?: number }) {
  if (!name) return <span className="av av-none" style={{ width: size, height: size }} title="Unassigned" aria-hidden="true">?</span>;
  return <span className="av" style={{ width: size, height: size }} title={name} aria-hidden="true">{initials(name)}</span>;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function hours(h: number) {
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
}

export function SeverityBadge({ severity }: { severity: "blocker" | "major" | "minor" | "trivial" }) {
  const label = { blocker: "Blocker", major: "Major", minor: "Minor", trivial: "Trivial" }[severity];
  return <span className={`sev sev-${severity}`} title={`Severity: ${label}`}>{label}</span>;
}

export function LabelChip({ label, href }: { label: string; href?: string }) {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const style = { ["--h" as string]: String(h) };
  return href ? <a href={href} className="lbl" style={style}>{label}</a> : <span className="lbl" style={style}>{label}</span>;
}

export function RegressionBadge() {
  return <span className="badge badge-bad" title="It worked in an earlier release and broke again">Regression</span>;
}
