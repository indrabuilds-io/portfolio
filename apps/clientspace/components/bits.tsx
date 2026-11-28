import { Icon } from "@p10/core/ui/icons.tsx";
import type { ApprovalStatus } from "@/lib/schema.ts";

export function StatusBadge({ status }: { status: ApprovalStatus }) {
  if (status === "approved") return <span className="badge badge-ok"><Icon name="check" size={13} /> Approved</span>;
  if (status === "changes") return <span className="badge badge-warn"><span className="dot" /> Changes requested</span>;
  return <span className="badge badge-info"><span className="dot" /> Waiting for client</span>;
}

export function fileKind(mime: string) {
  if (mime.startsWith("image/")) return "img";
  if (mime === "application/pdf") return "pdf";
  if (mime.includes("spreadsheet") || mime === "text/csv") return "xls";
  if (mime.includes("presentation")) return "ppt";
  if (mime.includes("word")) return "doc";
  if (mime === "application/zip") return "zip";
  return "txt";
}

/** Image files show a real thumbnail; other files show a coloured type tile. */
export function FileThumb({ mime, src, size = 44 }: { mime: string; src: string; size?: number }) {
  const k = fileKind(mime);
  if (k === "img")
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className="thumb" style={{ width: size, height: size }} loading="lazy" />;
  return <span className={`thumb tile-${k}`} style={{ width: size, height: size }}>{k.toUpperCase()}</span>;
}

export function ago(d: Date | string) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

export function dueText(due: string | null) {
  if (!due) return null;
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const d = Math.round((new Date(due).getTime() - today) / 86400_000);
  if (d < 0) return { text: `${-d} day${d === -1 ? "" : "s"} late`, late: true };
  if (d === 0) return { text: "Due today", late: true };
  if (d === 1) return { text: "Due tomorrow", late: false };
  return { text: `Due in ${d} days`, late: false };
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}
