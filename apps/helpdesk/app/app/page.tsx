import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { EscalatedBadge, PriorityBadge, SlaBadge, StatusBadge, ago, initials } from "@/components/badges.tsx";
import { auth } from "@/lib/auth.ts";
import { runEscalations } from "@/lib/alerts.ts";
import { VIEWS, isView, listTickets, slaState, viewCounts, type View } from "@/lib/tickets.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { listViews } from "@p10/core/views.ts";
import { queryOf } from "@p10/core/views-rules.ts";
import { SavedViews } from "@p10/core/ui/saved-views.tsx";
import { BulkBar, BulkCheck } from "@p10/core/ui/bulk.tsx";
import { removeViewAction, saveViewAction } from "../account-actions.ts";
import { bulkTicketsAction } from "../actions.ts";
import { backfillCategories, categoryCounts, getSla, topTags } from "@/lib/settings.ts";
import { CATEGORY_LABEL, isCategory } from "@/lib/insight-rules.ts";
import { overview } from "@/lib/overview.ts";

export const metadata = { title: "Inbox" };

type SP = Promise<Record<string, string | undefined>>;

export default async function Inbox({ searchParams }: { searchParams: SP }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const view: View = isView(sp.view) ? sp.view : "open";
  const q = (sp.q ?? "").trim();
  const sort = sp.sort ?? "";
  const category = isCategory(sp.category) ? sp.category : "";
  const tag = (sp.tag ?? "").trim().slice(0, 40);
  await runEscalations(s.workspaceId);
  await backfillCategories(s.workspaceId);
  const [hours, cats, tags] = await Promise.all([getSla(s.workspaceId), categoryCounts(s.workspaceId), topTags(s.workspaceId)]);
  const [tickets, counts] = await Promise.all([
    listTickets(s.workspaceId, s.userId, { view, q, sort, category, tag }),
    viewCounts(s.workspaceId, s.userId),
  ]);
  // U5 strip: only on the plain "Open" inbox, so search and filters stay focused.
  const o = view === "open" && !q && !category && !tag ? await overview(s.workspaceId) : null;
  const most = o ? Math.max(1, ...o.workload.map((w) => w.open)) : 1;
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(view !== "open" && { view }), ...(q && { q }), ...(sort && { sort }), ...(category && { category }), ...(tag && { tag }), ...patch });
    for (const [k, v] of [...p]) if (!v || (k === "view" && v === "open")) p.delete(k);
    return p.size ? `/app?${p}` : "/app";
  };

  return (
    <>
      <OnboardingSlot />
      <PageHead title={VIEWS[view]} sub={`${counts.open} open · ${counts.unassigned} unassigned · ${counts.urgent} urgent`}>
        <form action="/app" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Search tickets, customers, #1012" aria-label="Search tickets" />
          {view !== "open" && <input type="hidden" name="view" value={view} />}
        </form>
        <Link href="/app/new" className="btn btn-primary"><Icon name="plus" /> New ticket</Link>
      </PageHead>
      {o && (
        <section className="hd-today" aria-label="At a glance">
          <div className="grid cols-4">
            <div className="card stat"><div className="stat-label">Open</div><div className="stat-value">{counts.open}</div></div>
            <div className="card stat"><div className="stat-label">Waiting for a first reply</div><div className={`stat-value ${o.week.waiting ? "hd-warn" : ""}`}>{o.week.waiting}</div></div>
            <div className="card stat"><div className="stat-label">First reply · 7 days</div><div className="stat-value">{o.week.firstHours === null ? "—" : `${o.week.firstHours}h`}</div></div>
            <div className="card stat"><div className="stat-label">Solved · 7 days</div><div className="stat-value hd-ok">{o.week.solved}</div></div>
          </div>
          <div className="grid cols-2 hd-cards">
            <div className="card hd-next">
              <h2 className="hd-h">Answer next</h2>
              {o.next ? (
                <div className="hd-next-body">
                  <span className="hd-main"><strong>#{o.next.number} · {o.next.subject}</strong><span className="faint">Waiting {ago(o.next.created_at)} · a reply draft is ready on the ticket</span></span>
                  <Link href={`/app/t/${o.next.number}`} className="btn btn-primary btn-sm" aria-label={`Answer now: ticket ${o.next.number}`}>Answer now</Link>
                </div>
              ) : <p className="hd-allgood"><Icon name="check" size={15} /> Every customer has a first reply.</p>}
            </div>
            <div className="card">
              <h2 className="hd-h">Team workload</h2>
              <ul className="hd-load">
                {o.workload.map((w) => (
                  <li key={w.id}><span className="avatar hd-av">{initials(w.name)}</span><span className="hd-name">{w.name}</span>
                    <span className="hd-bar"><span style={{ width: `${(w.open / most) * 100}%` }} /></span><strong>{w.open}</strong></li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
      <SavedViews path="/app" current={queryOf(sp)} views={await listViews(auth.app, s, "/app")} save={saveViewAction} remove={removeViewAction} />
      {(cats.length > 0 || tags.length > 0) && (
        <div className="hd-filters">
          {cats.length > 0 && (
            <nav className="cat-chips" aria-label="Filter by category">
              <Link href={href({ category: "" })} aria-current={!category ? "true" : undefined}>All categories</Link>
              {cats.map((c) => <Link key={c.category} href={href({ category: c.category })} aria-current={category === c.category ? "true" : undefined}>{CATEGORY_LABEL[c.category]} <span className="n">{c.count}</span></Link>)}
            </nav>
          )}
          {tags.length > 0 && (
            <nav className="cat-chips" aria-label="Filter by tag">
              {tag && <Link href={href({ tag: "" })}>All tags</Link>}
              {tags.map((x) => <Link key={x.tag} href={href({ tag: x.tag })} aria-current={tag === x.tag ? "true" : undefined}>#{x.tag} <span className="n">{x.n}</span></Link>)}
            </nav>
          )}
        </div>
      )}

      <div className="inbox">
        <nav className="views" aria-label="Views">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={href({ view: v })} className="view-link" aria-current={v === view}>
              <span>{VIEWS[v]}</span>
              <span className="n">{counts[v]}</span>
            </Link>
          ))}
        </nav>

        <div className="stack" style={{ gap: 12 }}>
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <span className="muted">
              {tickets.length} ticket{tickets.length === 1 ? "" : "s"}
              {q && <> matching <strong>“{q}”</strong> <Link href={href({ q: "" })} className="btn btn-ghost btn-sm"><Icon name="x" size={14} /> Clear</Link></>}
            </span>
            <nav className="tabs" aria-label="Sort">
              <Link href={href({ sort: "" })} aria-current={!sort}>Newest</Link>
              <Link href={href({ sort: "priority" })} aria-current={sort === "priority"}>Priority</Link>
              <Link href={href({ sort: "oldest" })} aria-current={sort === "oldest"}>Oldest</Link>
            </nav>
          </div>
          <div className="card" style={{ overflow: "hidden" }}>
            {tickets.length === 0 ? (
              q ? (
                <Empty icon="search" title="No tickets match" sub="Try another word, a customer email or a ticket number." />
              ) : (
                <Empty icon="check" title="All caught up" sub="No tickets in this view." />
              )
            ) : (
              <>
              <BulkBar id="bulk-tickets" noun={["ticket", "tickets"]} action={bulkTicketsAction}
                ops={[{ value: "assign_me", label: "Assign to me" }, { value: "solved", label: "Mark solved" }, { value: "closed", label: "Close" }]} />
              {tickets.map((t) => (
                <div key={t.id} className="bulk-row"><BulkCheck form="bulk-tickets" id={String(t.number)} label={`#${t.number} ${t.subject}`} /><Link href={`/app/t/${t.number}`} className="t-row">
                  <span className="t-avatar" aria-hidden="true">{initials(t.customer_name)}</span>
                  <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      <span className="faint mono">#{t.number}</span>
                      <span className="t-subject" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.subject}</span>
                    </div>
                    <div className="t-preview">
                      <strong style={{ color: "var(--text)" }}>{t.customer_name}</strong> · {t.last_body}
                    </div>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <StatusBadge status={t.status} />
                      <PriorityBadge priority={t.priority} />
                      <EscalatedBadge at={t.escalated_at} />
                      <SlaBadge sla={slaState(t, Date.now(), hours)} />
                      {t.tags.slice(0, 2).map((tag) => <span key={tag} className="badge hide-sm">#{tag}</span>)}
                    </div>
                  </div>
                  <div className="t-meta">
                    <span>{ago(t.updated_at)}</span>
                    <span>{t.assignee_name ?? <em>Unassigned</em>}</span>
                    <span className="row" style={{ gap: 4 }}><Icon name="chat" size={13} /> {t.messages_count}</span>
                  </div>
                </Link></div>
              ))}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
