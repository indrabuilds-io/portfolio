import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { Files, StatusBadge, ago } from "@/components/badges.tsx";
import { CustomerReplyForm } from "@/components/forms.tsx";
import { RatingForm } from "@/components/insight-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { ticketByToken } from "@/lib/tickets.ts";

export const metadata = { title: "Your request", robots: { index: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string }> };

export default async function Status({ params, searchParams }: Props) {
  await auth.ready();
  const { token } = await params;
  const found = await ticketByToken(token);
  if (!found) notFound();
  const { ticket: t, messages, files } = found;
  const isNew = (await searchParams).new === "1";
  return (
    <main id="main" tabIndex={-1} className="pub">
      <div className="pub-card" style={{ padding: 0 }}>
        <div className="row"><BrandMark brand={brand} /><strong>{t.workspace_name} support</strong></div>
        {isNew && (
          <div className="card card-pad row" style={{ gap: 12 }}>
            <span className="badge badge-ok"><Icon name="check" size={13} /> Sent</span>
            <span>We got your request. Keep this link to follow the reply.</span>
          </div>
        )}
        <div>
          <p className="faint mono">Request #{t.number}</p>
          <h1 style={{ fontSize: 26 }}>{t.subject}</h1>
          <div style={{ marginTop: 8 }}><StatusBadge status={t.status} /></div>
        </div>
        <div className="stack">
          {messages.map((m) => (
            <article key={m.id} className={`card msg ${m.kind === "reply" ? "reply" : ""}`}>
              <header className="row between">
                <strong>{m.kind === "reply" ? `${m.author_name} · Support` : "You"}</strong>
                <span className="faint">{ago(m.created_at)}</span>
              </header>
              <p className="msg-body">{m.body}</p>
              <Files files={files.filter((f) => Number(f.message_id) === Number(m.id))} base={`/status/${token}/files`} />
            </article>
          ))}
        </div>
        {(t.status === "solved" || t.status === "closed") && (t.rating ? (
          <div className="card card-pad row" style={{ gap: 10 }}>
            <span className="badge badge-ok"><Icon name="star" size={13} /> You rated us {t.rating}/5</span>
            <span className="muted">Thank you for the feedback.</span>
          </div>
        ) : <RatingForm token={token} />)}
        <CustomerReplyForm token={token} />
      </div>
    </main>
  );
}
