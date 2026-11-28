import { Icon } from "@p10/core/ui/icons.tsx";
import type { Priority, Status } from "@/lib/schema.ts";

const STATUS: Record<Status, string> = { open: "badge-info", pending: "badge-warn", solved: "badge-ok", closed: "" };
const PRIORITY: Record<Priority, string> = { urgent: "badge-bad", high: "badge-warn", normal: "", low: "" };

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge ${STATUS[status]}`}>
      <span className="dot" /> {status[0]!.toUpperCase() + status.slice(1)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "normal" || priority === "low") return <span className="badge">{priority === "low" ? "Low" : "Normal"}</span>;
  return <span className={`badge ${PRIORITY[priority]}`}>{priority === "urgent" ? "Urgent" : "High"}</span>;
}

export function EscalatedBadge({ at }: { at?: Date | null }) {
  if (!at) return null;
  return <span className="badge badge-bad" title="The first reply was late, so the escalation rule flagged this ticket"><Icon name="bolt" size={12} /> Escalated</span>;
}

export function SlaBadge({ sla }: { sla: { overdue: boolean; minutes: number } | null }) {
  if (!sla) return null;
  const t = sla.minutes >= 120 ? `${Math.round(sla.minutes / 60)}h` : `${sla.minutes}m`;
  return sla.overdue ? (
    <span className="badge badge-bad" title="First reply is late"><Icon name="clock" size={12} /> {t} overdue</span>
  ) : (
    <span className="badge" title="Time left for the first reply"><Icon name="clock" size={12} /> {t} left</span>
  );
}

export function ago(d: Date | string) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** Files on one message. Images show a small preview. */
export function Files({ files, base }: { files: { id: string; name: string; mime: string; size_bytes: number }[]; base: string }) {
  if (!files.length) return null;
  return (
    <ul className="files" aria-label="Attachments">
      {files.map((f) => (
        <li key={f.id}>
          <a href={`${base}/${f.id}?inline=1`} target="_blank" rel="noreferrer" className="file-chip">
            {f.mime.startsWith("image/")
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={`${base}/${f.id}?inline=1`} alt="" />
              : <Icon name="file" size={15} />}
            <span className="file-name">{f.name}</span>
            <span className="faint">{f.size_bytes < 1024 * 1024 ? `${Math.max(1, Math.round(f.size_bytes / 1024))} KB` : `${(f.size_bytes / 1048576).toFixed(1)} MB`}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}
