import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { deleteContactAction, deleteReminderAction, toggleReminderAction } from "@/app/actions.ts";
import { STAGE_LABEL, dueState, type Stage } from "@/lib/pipeline.ts";
import type { Contact, Reminder } from "@/lib/pipeline-data.ts";

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
const DUE_TEXT = { late: "Late", today: "Today", soon: "Soon", later: "" } as const;

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`badge stage stage-${stage}`}>{STAGE_LABEL[stage]}</span>;
}

export function DueChip({ due, done }: { due: string; done?: boolean }) {
  if (done) return <span className="faint" style={{ fontSize: 12.5 }}>{fmt(due)}</span>;
  const s = dueState(due, today());
  return <span className={`due due-${s}`}><Icon name="clock" size={12} /> {DUE_TEXT[s] ? `${DUE_TEXT[s]} · ` : ""}{fmt(due)}</span>;
}

export function ReminderList({ items, showJob }: { items: Reminder[]; showJob?: boolean }) {
  if (!items.length) return <p className="faint" style={{ fontSize: 13, margin: 0 }}>No reminders.</p>;
  return (
    <ul className="reminders">
      {items.map((r) => (
        <li key={r.id} className={r.done_at ? "is-done" : ""}>
          <form action={toggleReminderAction}>
            <input type="hidden" name="id" value={r.id} />
            <button className={`tick ${r.done_at ? "on" : ""}`} role="checkbox" aria-checked={!!r.done_at} aria-label={r.text}>
              {r.done_at && <Icon name="check" size={12} />}
            </button>
          </form>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="rem-text">{r.text}</span>
            {showJob && r.job_id && <Link href={`/app/jobs/${r.job_id}`} className="faint rem-job">{r.title} · {r.company}</Link>}
          </span>
          <DueChip due={r.due_date} done={!!r.done_at} />
          <form action={deleteReminderAction}>
            <input type="hidden" name="id" value={r.id} />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete reminder “${r.text}”`}><Icon name="x" size={12} /></button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export function ContactList({ items, showJob }: { items: Contact[]; showJob?: boolean }) {
  if (!items.length) return <p className="faint" style={{ fontSize: 13, margin: 0 }}>No contacts yet.</p>;
  return (
    <ul className="contacts">
      {items.map((c) => (
        <li key={c.id}>
          <span className="c-avatar" aria-hidden="true">{c.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase()}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <strong>{c.name}</strong>{c.role ? <span className="faint"> · {c.role}</span> : null}{c.company && showJob ? <span className="faint"> · {c.company}</span> : null}
            <span className="c-meta">
              {c.email && <a href={`mailto:${c.email}`} className="link-accent">{c.email}</a>}
              {c.link && <a href={c.link} target="_blank" rel="noopener noreferrer" className="link-accent">Profile <Icon name="external" size={11} /></a>}
              {showJob && c.job_id && <Link href={`/app/jobs/${c.job_id}`} className="faint">{c.job_title}</Link>}
            </span>
            {c.notes && <span className="muted c-notes">{c.notes}</span>}
          </span>
          <form action={deleteContactAction}>
            <input type="hidden" name="id" value={c.id} />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove contact ${c.name}`}><Icon name="x" size={12} /></button>
          </form>
        </li>
      ))}
    </ul>
  );
}
