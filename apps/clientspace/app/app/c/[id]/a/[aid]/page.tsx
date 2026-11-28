import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { StatusBadge, ago, dueText, fileKind } from "@/components/bits.tsx";
import { AgencyCommentForm, NewVersionForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getApproval, getClient } from "@/lib/portal.ts";

type Props = { params: Promise<{ id: string; aid: string }> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const a = s ? await getApproval(s.workspaceId, (await params).aid) : null;
  return { title: a?.approval.title ?? "Approval" };
}

export default async function ApprovalPage({ params }: Props) {
  const s = await auth.requireSession();
  const { id, aid } = await params;
  const [client, found] = await Promise.all([getClient(s.workspaceId, id), getApproval(s.workspaceId, aid)]);
  if (!client || !found || found.approval.client_id !== client.id) notFound();
  const { approval: a, comments } = found;
  const due = a.status === "pending" ? dueText(a.due_date) : null;
  const kind = a.file_mime ? fileKind(a.file_mime) : null;

  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18, alignItems: "flex-start" }}>
        <Link href={`/app/c/${client.id}`} className="btn btn-ghost btn-icon" aria-label={`Back to ${client.name}`}><Icon name="arrowLeft" /></Link>
        <div>
          <p className="faint">{client.name} · version {a.version}</p>
          <h1 className="page-title" style={{ fontSize: 26 }}>{a.title}</h1>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <StatusBadge status={a.status} />
            {due && <span className={`badge ${due.late ? "badge-bad" : ""}`}>{due.text}</span>}
          </div>
        </div>
      </div>

      <div className="grid split">
        <div className="stack">
          {a.file_id && (
            <div className="card preview">
              {kind === "img" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/files/${a.file_id}?inline=1`} alt={a.file_name ?? ""} />
              ) : kind === "pdf" ? (
                <iframe src={`/api/files/${a.file_id}?inline=1`} title={a.file_name ?? "File"} />
              ) : (
                <div className="empty"><p>{a.file_name}</p></div>
              )}
              <div className="row between preview-bar">
                <span className="faint">{a.file_name}</span>
                <a href={`/api/files/${a.file_id}`} className="btn btn-sm"><Icon name="download" size={14} /> Download</a>
              </div>
            </div>
          )}
          {a.description && <p className="card card-pad" style={{ whiteSpace: "pre-wrap" }}>{a.description}</p>}
        </div>

        <aside className="stack">
          {a.status === "changes" && (
            <section className="card card-pad stack">
              <h2 style={{ fontSize: 16 }}>Send a new version</h2>
              <NewVersionForm clientId={client.id} approvalId={a.id} />
            </section>
          )}
          {a.status === "approved" && (
            <section className="card card-pad row approved-note">
              <span className="feature-icon" style={{ width: 38, height: 38 }}><Icon name="check" size={18} /></span>
              <div><strong>Approved by {a.decided_by}</strong><div className="faint">{ago(a.decided_at!)}</div></div>
            </section>
          )}
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Conversation</h2>
            {comments.length === 0 && <p className="faint">No comments yet.</p>}
            {comments.map((c) => (
              <div key={c.id} className={`bubble ${c.from_client ? "client" : ""}`}>
                <div className="row between"><strong>{c.author_name}{c.from_client && " (client)"}</strong><span className="faint">{ago(c.created_at)}</span></div>
                <p style={{ whiteSpace: "pre-wrap" }}>{c.body}</p>
              </div>
            ))}
            <AgencyCommentForm approvalId={a.id} />
          </section>
        </aside>
      </div>
    </>
  );
}
