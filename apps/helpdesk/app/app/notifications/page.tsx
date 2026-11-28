import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon, type IconName } from "@p10/core/ui/icons.tsx";
import { ago } from "@/components/badges.tsx";
import { auth } from "@/lib/auth.ts";
import { listNotifications, runEscalations, type NotifyKind } from "@/lib/alerts.ts";
import { markAllReadAction, openNotificationAction } from "../../actions.ts";

export const metadata = { title: "Notifications" };

const ICON: Record<NotifyKind, IconName> = { escalated: "bolt", assigned: "users", customer_reply: "chat", rating: "star" };

export default async function Notifications() {
  const s = await auth.requireSession();
  await runEscalations(s.workspaceId);
  const rows = await listNotifications(s.workspaceId, s.userId);
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <>
      <PageHead title="Notifications" sub="Escalations, tickets assigned to you, customer replies and ratings.">
        {unread > 0 && (
          <form action={markAllReadAction}>
            <button className="btn"><Icon name="check" size={16} /> Mark all as read</button>
          </form>
        )}
      </PageHead>
      <div className="card" style={{ overflow: "hidden", maxWidth: 820 }}>
        {rows.length === 0 ? (
          <Empty icon="bell" title="Nothing new" sub="You will be told here when a ticket needs you." />
        ) : (
          rows.map((n) => (
            <form key={n.id} action={openNotificationAction}>
              <input type="hidden" name="id" value={n.id} />
              <button className={`note-row ${n.read_at ? "" : "unread"}`}>
              {!n.read_at && <span className="sr-only">Unread: </span>}
                <span className="dot" aria-hidden="true" />
                <Icon name={ICON[n.kind]} size={16} />
                <span style={{ flex: 1, minWidth: 0 }}>{n.body}</span>
                <span className="faint" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{ago(n.created_at)}</span>
              </button>
            </form>
          ))
        )}
      </div>
    </>
  );
}
