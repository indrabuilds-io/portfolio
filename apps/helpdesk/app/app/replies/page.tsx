import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SaveReplyForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listReplies } from "@/lib/tickets.ts";
import { deleteReplyAction } from "../../actions.ts";

export const metadata = { title: "Saved replies" };

export default async function Replies() {
  const s = await auth.requireSession();
  const replies = await listReplies(s.workspaceId);
  return (
    <>
      <PageHead title="Saved replies" sub="Answers you send often, one click away in every ticket." />
      <div className="grid overview-grid" style={{ alignItems: "start" }}>
        <div className="stack">
          {replies.length === 0 && <div className="card"><Empty icon="chat" title="No saved replies yet" /></div>}
          {replies.map((r) => (
            <article key={r.id} className="card card-pad stack" style={{ gap: 8 }}>
              <div className="row between">
                <h3 style={{ fontSize: 16 }}>{r.title}</h3>
                <form action={deleteReplyAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="btn btn-ghost btn-sm btn-danger" aria-label={`Delete ${r.title}`}>
                    <Icon name="trash" size={14} />
                  </button>
                </form>
              </div>
              <p className="muted" style={{ whiteSpace: "pre-wrap", fontSize: 14 }}>{r.body}</p>
            </article>
          ))}
        </div>
        <SaveReplyForm />
      </div>
    </>
  );
}
