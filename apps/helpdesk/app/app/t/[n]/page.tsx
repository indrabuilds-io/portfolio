import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { EscalatedBadge, Files, PriorityBadge, SlaBadge, StatusBadge, ago, initials } from "@/components/badges.tsx";
import { customerByEmail, otherTickets } from "@/lib/customers.ts";
import { AutoSelect, Composer, TagsForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getTicket, listReplies, members, slaState } from "@/lib/tickets.ts";
import { listArticles, suggestArticles } from "@/lib/kb.ts";
import { headers } from "next/headers";
import { ticketInsights } from "@/lib/insights.ts";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/insight-rules.ts";
import { ClaudeInsightsButton } from "@/components/insight-forms.tsx";
import { myRatings } from "@p10/core/ai-feedback.ts";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { rateAiAction } from "../../../account-actions.ts";
import { updateTicketAction } from "../../../actions.ts";
import { getSla } from "@/lib/settings.ts";

type Props = { params: Promise<{ n: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: `Ticket #${(await params).n}` };
}

const when = (d: Date) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));

export default async function TicketPage({ params }: Props) {
  const s = await auth.requireSession();
  const number = Number((await params).n);
  const found = await getTicket(s.workspaceId, number);
  if (!found) notFound();
  const { ticket: t, messages, files } = found;
  const [team, saved, customer, others] = await Promise.all([
    members(s.workspaceId), listReplies(s.workspaceId), customerByEmail(s.workspaceId, t.customer_email),
    otherTickets(s.workspaceId, t.customer_email, t.number),
  ]);
  // Suggested help articles: matched on the subject and what the customer wrote (built-in, no AI key needed).
  const customerText = messages.filter((m) => m.kind === "customer").map((m) => m.body).join(" ");
  const [suggested, published] = await Promise.all([
    suggestArticles(s.workspaceId, `${t.subject} ${t.subject} ${customerText}`, { publishedOnly: false }),
    listArticles(s.workspaceId, { publishedOnly: true }),
  ]);
  const ins = await ticketInsights(s.workspaceId, t, messages);
  const rated = await myRatings(s, "ticket_insights", [`t-${t.number}`]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const articleUrl = (slug: string) => `${origin}/help/${s.workspaceId}/articles/${slug}`;
  const linkable = [
    ...suggested.filter((a) => a.published),
    ...published.filter((p) => !suggested.some((x) => x.id === p.id)),
  ].map((a) => ({ title: a.title, url: articleUrl(a.slug) }));
  const firstReplyMin = t.first_response_at
    ? Math.round((new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime()) / 60_000)
    : null;

  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18, alignItems: "flex-start" }}>
        <Link href="/app" className="btn btn-ghost btn-icon" aria-label="Back to inbox"><Icon name="arrowLeft" /></Link>
        <div style={{ minWidth: 0 }}>
          <p className="faint mono">#{t.number} · via {t.channel === "web" ? "support form" : t.channel}</p>
          <h1 className="page-title" style={{ fontSize: 24 }}>{t.subject}</h1>
          <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            <StatusBadge status={t.status} />
            <PriorityBadge priority={t.priority} />
            <SlaBadge sla={slaState(t, Date.now(), await getSla(s.workspaceId))} />
            {t.category && <span className="badge">{CATEGORY_LABEL[t.category as keyof typeof CATEGORY_LABEL] ?? t.category}</span>}
            <EscalatedBadge at={t.escalated_at} />
            {t.rating ? <span className="badge" title={t.rating_comment || "Customer rating"}><Icon name="star" size={12} /> Rated {t.rating}/5</span> : null}
          </div>
        </div>
      </div>

      <div className="ticket">
        <div className="thread">
          <section className="card insights" aria-label="Ticket insights">
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <span className="label row" style={{ gap: 6 }}><Icon name="sparkles" size={14} /> Ticket insights</span>
              <span className="row" style={{ gap: 8 }}>
                <span className={`badge ${ins.insight.source === "ai" ? "badge-accent" : ""}`}>{ins.insight.source === "ai" ? "Claude" : "Built-in"}</span>
                {ins.canUseAi && <ClaudeInsightsButton number={t.number} label={ins.insight.source === "ai" ? "Ask again" : "Ask Claude"} />}
              </span>
            </div>
            <p className="ins-summary">{ins.insight.summary}</p>
            {ins.staleAi && <p className="faint" style={{ fontSize: 12.5 }}>New messages since Claude&apos;s last look — showing built-in insights.</p>}
            <div className="ins-facts">
              <span><span className="faint">Category</span> <strong>{CATEGORY_LABEL[ins.insight.category]}</strong></span>
              <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="faint">Suggested priority</span> <PriorityBadge priority={ins.insight.priority} />
                <span className="faint" style={{ fontSize: 12.5 }}>{ins.insight.reason}</span>
                {ins.insight.priority !== t.priority && (
                  <form action={updateTicketAction}>
                    <input type="hidden" name="number" value={t.number} />
                    <input type="hidden" name="priority" value={ins.insight.priority} />
                    <button className="btn btn-sm">Apply {ins.insight.priority}</button>
                  </form>
                )}
              </span>
            </div>
            <AiRating feature="ticket_insights" refId={`t-${t.number}`} source={ins.insight.source} initial={rated[`ticket_insights:t-${t.number}`] ?? 0} action={rateAiAction} label="Were these insights useful?" />
            {ins.solution && (
              <div className="ins-solution">
                <span className="faint">Suggested solution from the knowledge base</span>
                <Link href={`/app/kb/${ins.solution.id}`} className="t-subject">{ins.solution.title}</Link>
                <p className="muted" style={{ fontSize: 13.5 }}>{ins.solution.excerpt}</p>
              </div>
            )}
            {ins.similar.length > 0 && (
              <div className="stack" style={{ gap: 2 }}>
                <span className="faint">Similar tickets</span>
                {ins.similar.map((o) => (
                  <Link key={o.number} href={`/app/t/${o.number}`} className="other-ticket">
                    <span className="mono faint">#{o.number}</span> <span className="ellipsis">{o.subject}</span> <StatusBadge status={o.status as never} />
                  </Link>
                ))}
              </div>
            )}
            <p className="faint" style={{ fontSize: 12 }}>Advice only — nothing changes until you apply it.</p>
          </section>
          {messages.map((m) =>
            m.kind === "event" ? (
              <p key={m.id} className="event">{m.author_name} {m.body} · {ago(m.created_at)}</p>
            ) : (
              <article key={m.id} className={`card msg ${m.kind}`}>
                <header className="row between">
                  <span className="row" style={{ gap: 10 }}>
                    <span className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>{initials(m.author_name)}</span>
                    <strong>{m.author_name}</strong>
                    {m.kind === "note" && <span className="badge badge-warn">Internal note</span>}
                    {m.kind === "reply" && <span className="badge badge-accent">Agent</span>}
                  </span>
                  <time className="faint" dateTime={new Date(m.created_at).toISOString()} title={when(m.created_at)}>{ago(m.created_at)}</time>
                </header>
                <p className="msg-body">{m.body}</p>
                <Files files={files.filter((f) => Number(f.message_id) === Number(m.id))} base="/api/files" />
              </article>
            ),
          )}
          <Composer number={t.number} customer={t.customer_name} saved={saved} articles={linkable} />
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <section className="card side-card">
            <div className="row" style={{ gap: 12 }}>
              <span className="t-avatar">{initials(t.customer_name)}</span>
              <div style={{ minWidth: 0 }}>
                <strong>{t.customer_name}</strong>
                <div className="faint" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t.customer_email}</div>
                {customer?.company && <div className="faint">{customer.company}</div>}
              </div>
            </div>
            {customer && <Link href={`/app/customers/${customer.id}`} className="btn btn-sm"><Icon name="users" size={14} /> View customer profile</Link>}
            {others.length > 0 && (
              <div className="stack" style={{ gap: 4 }}>
                <span className="label">Other tickets from {t.customer_name.split(" ")[0]}</span>
                {others.map((o) => (
                  <Link key={o.number} href={`/app/t/${o.number}`} className="other-ticket">
                    <span className="mono faint">#{o.number}</span> <span className="ellipsis">{o.subject}</span> <StatusBadge status={o.status as never} />
                  </Link>
                ))}
              </div>
            )}
            <a href={`/status/${t.public_token}`} target="_blank" rel="noopener" className="btn btn-sm">
              <Icon name="eye" size={14} /> What the customer sees
            </a>
          </section>
          <section className="card side-card" aria-label="Suggested articles">
            <span className="label row" style={{ gap: 6 }}><Icon name="file" size={14} /> Suggested articles</span>
            {suggested.length === 0 ? (
              <p className="faint" style={{ fontSize: 13 }}>No article fits this ticket yet. <Link href="/app/kb/new" className="link">Write one</Link></p>
            ) : (
              <div className="stack" style={{ gap: 4 }}>
                {suggested.map((a) => (
                  <Link key={a.id} href={`/app/kb/${a.id}`} className="other-ticket" title={`Matched: ${a.words.join(", ")}`}>
                    <span className="ellipsis">{a.title}</span>
                    {!a.published && <span className="badge">Draft</span>}
                  </Link>
                ))}
                <p className="faint" style={{ fontSize: 12 }}>Matched on words in the ticket. Use “Insert article link” in the reply box to send one.</p>
              </div>
            )}
          </section>
          <section className="card side-card">
            <AutoSelect number={t.number} name="status" label="Status" value={t.status}
              options={["open", "pending", "solved", "closed"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))} />
            <AutoSelect number={t.number} name="priority" label="Priority" value={t.priority}
              options={["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))} />
            <AutoSelect number={t.number} name="assignee" label="Assignee" value={t.assignee_id ?? ""}
              options={[{ value: "", label: "Unassigned" }, ...team.map((m) => ({ value: m.id, label: m.id === s.userId ? `${m.name} (you)` : m.name }))]} />
            <AutoSelect number={t.number} name="category" label="Category" value={t.category ?? ""}
              options={[...(t.category ? [] : [{ value: "", label: "Not set" }]), ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]} />
            <TagsForm number={t.number} tags={t.tags} />
          </section>
          <section className="card side-card">
            <dl className="meta" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 14px", margin: 0, fontSize: 14 }}>
              <dt className="faint">Created</dt><dd style={{ margin: 0 }}>{when(t.created_at)}</dd>
              <dt className="faint">First reply</dt>
              <dd style={{ margin: 0 }}>{firstReplyMin === null ? "Not yet" : firstReplyMin < 60 ? `${firstReplyMin} min` : `${(firstReplyMin / 60).toFixed(1)} h`}</dd>
              <dt className="faint">Updated</dt><dd style={{ margin: 0 }}>{ago(t.updated_at)}</dd>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}
