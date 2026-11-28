import { Icon } from "@p10/core/ui/icons.tsx";
import type { Priority } from "@/lib/schema.ts";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

const HUES = [262, 330, 174, 32, 210, 145];
function hue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}

export function Initials({ name, small }: { name: string; small?: boolean }) {
  const h = hue(name);
  return (
    <span className={`person ${small ? "sm" : ""}`} title={name}
      style={{ background: `hsl(${h} 80% 92%)`, color: `hsl(${h} 60% 28%)` }}>
      {initials(name)}
    </span>
  );
}

export function PriorityDot({ priority }: { priority: Priority }) {
  const label = priority === "high" ? "High priority" : priority === "medium" ? "Medium priority" : "Low priority";
  return <span className={`prio prio-${priority}`} role="img" title={label} aria-label={label} />;
}

/** Days from today (UTC, so server and browser agree) to a YYYY-MM-DD date. */
export function daysUntil(due: string) {
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  return Math.round((new Date(due).getTime() - today) / 86400_000);
}

export function dueLabel(due: string) {
  const d = daysUntil(due);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d < 0) return `${-d} days late`;
  if (d < 7) return `In ${d} days`;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(due));
}

export function DueChip({ due, done }: { due: string | null; done?: boolean }) {
  if (!due) return null;
  if (done) {
    // Finished work shows the date, never "late".
    const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(due));
    return <span className="mini" title={`Due ${due}`}><Icon name="clock" size={12} /> {date}</span>;
  }
  const d = daysUntil(due);
  const cls = d < 0 ? "late" : d <= 1 ? "soon" : "";
  return (
    <span className={`mini ${cls}`} title={`Due ${due}`}>
      <Icon name="clock" size={12} /> {dueLabel(due)}
    </span>
  );
}

/** Same label always gets the same colour. */
const LABEL_COLORS = ["violet", "pink", "teal", "amber", "blue", "green"];
export function labelColor(l: string) {
  let h = 0;
  for (const ch of l) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LABEL_COLORS[h % LABEL_COLORS.length];
}
