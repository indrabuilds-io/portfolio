import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { FileThumb, StatusBadge, ago, dueText } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { openQueue } from "@/lib/portal.ts";

export const metadata = { title: "Approvals" };

export default async function Approvals() {
  const s = await auth.requireSession();
  const queue = await openQueue(s.workspaceId);
  const changes = queue.filter((a) => a.status === "changes");
  const waiting = queue.filter((a) => a.status === "pending");
  const list = (items: typeof queue) => (
    <div className="stack">
      {items.map((a) => {
        const due = a.status === "pending" ? dueText(a.due_date) : null;
        return (
          <Link key={a.id} href={`/app/c/${a.client_id}/a/${a.id}`} className="card approval-row lift">
            {a.file_id && a.file_mime ? <FileThumb mime={a.file_mime} src={`/api/files/${a.file_id}?inline=1`} size={52} /> : <span className="thumb tile-txt" style={{ width: 52, height: 52 }}>—</span>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="dot" style={{ color: a.client_color }} />
                <span className="faint">{a.client_name}</span>
              </div>
              <strong>{a.title}</strong>
              <p className="faint">Sent {ago(a.created_at)}{a.comments ? ` · ${a.comments} comments` : ""}</p>
            </div>
            <div className="stack" style={{ gap: 6, justifyItems: "end" }}>
              <StatusBadge status={a.status} />
              {due && <span className={`faint ${due.late ? "late" : ""}`}>{due.text}</span>}
            </div>
          </Link>
        );
      })}
    </div>
  );
  return (
    <>
      <PageHead title="Approvals" sub="Everything that is not approved yet, across all clients" />
      {queue.length === 0 ? (
        <div className="card"><Empty icon="check" title="Nothing open" sub="Every item has been approved." /></div>
      ) : (
        <div className="stack" style={{ gap: 22 }}>
          {changes.length > 0 && (
            <section className="stack" style={{ gap: 10 }}>
              <h2 className="group-title warn">Your turn: changes requested ({changes.length})</h2>
              {list(changes)}
            </section>
          )}
          {waiting.length > 0 && (
            <section className="stack" style={{ gap: 10 }}>
              <h2 className="group-title">Waiting for the client ({waiting.length})</h2>
              {list(waiting)}
            </section>
          )}
        </div>
      )}
    </>
  );
}
