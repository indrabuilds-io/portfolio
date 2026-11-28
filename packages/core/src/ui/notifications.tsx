import type { NotificationRow } from "../notify.ts";
import { ago, formatWhen, type NotificationKind } from "../prefs-rules.ts";
import { Icon } from "./icons.tsx";
import { Empty, PageHead } from "./shell.tsx";

/** /app/notifications for apps using the shared module (G2e). Opening one marks it read and goes to its screen. */
export function NotificationsView({ rows, kinds, timeZone, open, markAll, sub }: {
  rows: NotificationRow[]; kinds: NotificationKind[]; timeZone: string | null;
  open: (fd: FormData) => Promise<void>; markAll: () => Promise<void>; sub: string;
}) {
  const unread = rows.filter((r) => !r.read_at).length;
  const label = Object.fromEntries(kinds.map((k) => [k.key, k.label]));
  return (
    <>
      <PageHead title="Notifications" sub={sub}>
        {unread > 0 && <form action={markAll}><button className="btn"><Icon name="check" size={16} /> Mark all as read</button></form>}
      </PageHead>
      <div className="card" style={{ overflow: "hidden", maxWidth: 820 }}>
        {rows.length === 0 ? (
          <Empty icon="bell" title="Nothing new" sub="You choose which kinds you get on the Account page." />
        ) : rows.map((n) => (
          <form key={n.id} action={open}>
            <input type="hidden" name="id" value={n.id} />
            <button className={`note-row ${n.read_at ? "" : "unread"}`}>
              {!n.read_at && <span className="sr-only">Unread: </span>}
              <span className="dot" aria-hidden="true" />
              <Icon name="bell" size={16} />
              <span style={{ flex: 1, minWidth: 0 }}>{n.body}<span className="faint note-kind"> · {label[n.kind] ?? n.kind}</span></span>
              <span className="faint" style={{ fontSize: 12.5, whiteSpace: "nowrap" }} title={formatWhen(n.created_at, timeZone)}>{ago(n.created_at)}</span>
            </button>
          </form>
        ))}
      </div>
    </>
  );
}
