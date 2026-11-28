import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ago } from "@/components/bits.tsx";
import { AssignForm, MoveButtons, TagsForm } from "@/components/g14b.tsx";
import { auth } from "@/lib/auth.ts";
import { answerFields, display } from "@/lib/fields.ts";
import { getForm } from "@/lib/forms.ts";
import { getResponse, team } from "@/lib/g14b.ts";
import { movesFor, R_LABEL } from "@/lib/g14b-rules.ts";

export const metadata = { title: "Response" };

type Props = { params: Promise<{ id: string; n: string }> };

/** G14b: one response, its status pipeline, who it is assigned to, its tags and its history. */
export default async function ResponsePage({ params }: Props) {
  const s = await auth.requireSession();
  const { id, n } = await params;
  const f = await getForm(s.workspaceId, id);
  if (!f) notFound();
  const found = await getResponse(s.workspaceId, f.id, Number(n));
  if (!found) notFound();
  const { row: r, events } = found;
  const people = await team(s.workspaceId);
  const canDecide = s.role === "owner" || s.role === "admin" || r.assignee_id === s.userId;
  const moves = movesFor(r.status).filter((m) => (m !== "approve" && m !== "reject") || canDecide);
  return (
    <>
      <div className="row between" style={{ marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href={`/app/f/${f.id}?tab=answers`} className="btn btn-ghost btn-icon" aria-label="All answers"><Icon name="arrowLeft" /></Link>
          <div>
            <p className="faint">{f.title} · received {ago(r.created_at)}{r.submitted_by_name ? ` · sent by ${r.submitted_by_name}` : ""}</p>
            <h1 className="page-title" style={{ fontSize: 26 }}>Response #{r.number}</h1>
          </div>
        </div>
        <span className={`badge rs-${r.status}`} aria-label="Response status">{R_LABEL[r.status]}</span>
      </div>
      <div className="grid split">
        <section className="card card-pad stack" aria-label="Answers">
          {answerFields(f.fields).map((q) => (
            <div key={q.id}>
              <p className="label" style={{ margin: 0 }}>{q.label}</p>
              <p style={{ margin: "2px 0 0" }} className="pre">{display(r.answers[q.id]) || <span className="faint">—</span>}</p>
            </div>
          ))}
        </section>
        <div className="stack">
          <section className="card card-pad stack" aria-label="Decision">
            <h2 className="h2">Status</h2>
            {r.status === "in_review" && !canDecide && <p className="faint" style={{ margin: 0 }}>Waiting for {r.assignee_name ?? "an owner or admin"} to approve or reject.</p>}
            <MoveButtons id={r.id} moves={moves} />
          </section>
          <section className="card card-pad stack" aria-label="Assignment">
            <h2 className="h2">Assigned to</h2>
            <AssignForm id={r.id} assigneeId={r.assignee_id} team={people} />
          </section>
          <section className="card card-pad stack" aria-label="Tag this response">
            <h2 className="h2">Tags</h2>
            <TagsForm id={r.id} tags={r.tags} />
          </section>
          <section className="card card-pad stack" aria-label="Response history">
            <h2 className="h2">History</h2>
            {events.length === 0 && <p className="faint">No changes yet.</p>}
            <ul className="rs-history">
              {events.map((e) => <li key={e.id}><strong>{e.actor}</strong> {e.body} <span className="faint">· {ago(e.created_at)}</span></li>)}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
