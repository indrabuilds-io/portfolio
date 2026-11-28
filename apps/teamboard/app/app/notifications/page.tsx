import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { listNotifications } from "@/lib/collab.ts";
import { markAllReadAction, openNotificationAction } from "../../actions.ts";

export const metadata = { title: "Notifications" };

const ago = (d: Date) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export default async function Notifications() {
  const s = await auth.requireSession();
  const rows = await listNotifications(s.workspaceId, s.userId);
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <>
      <PageHead title="Notifications" sub="When a teammate @mentions you or gives you a task.">
        {unread > 0 && (
          <form action={markAllReadAction}><button className="btn"><Icon name="check" size={16} /> Mark all as read</button></form>
        )}
      </PageHead>
      <div className="card" style={{ overflow: "hidden", maxWidth: 820 }}>
        {rows.length === 0 ? (
          <Empty icon="bell" title="Nothing new" sub="Type @name in a comment to bring a teammate in." />
        ) : rows.map((n) => (
          <form key={n.id} action={openNotificationAction}>
            <input type="hidden" name="id" value={n.id} />
            <button className={`note-row ${n.read_at ? "" : "unread"}`}>
              {!n.read_at && <span className="sr-only">Unread: </span>}
              <span className="dot" aria-hidden="true" />
              <Icon name={n.kind === "mention" ? "chat" : "users"} size={16} />
              <span style={{ flex: 1, minWidth: 0 }}>{n.body}</span>
              <span className="faint" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{ago(n.created_at)}</span>
            </button>
          </form>
        ))}
      </div>
    </>
  );
}
