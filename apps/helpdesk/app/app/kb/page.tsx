import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ago } from "@/components/badges.tsx";
import { auth } from "@/lib/auth.ts";
import { listArticles } from "@/lib/kb.ts";

export const metadata = { title: "Knowledge base" };

export default async function KnowledgeBase({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string }> }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const rows = await listArticles(s.workspaceId, { q });
  const published = rows.filter((a) => a.published).length;
  const groups = new Map<string, typeof rows>();
  for (const a of rows) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
  return (
    <>
      <PageHead title="Knowledge base" sub="Help articles for customers. Published ones appear in your public help centre and as suggestions.">
        <form action="/app/kb" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Search articles" aria-label="Search articles" />
        </form>
        <Link href="/app/kb/new" className="btn btn-primary"><Icon name="plus" size={16} /> New article</Link>
      </PageHead>
      {sp.saved && <p className="badge badge-ok" role="status" style={{ marginBottom: 14 }}><Icon name="check" size={12} /> Article saved</p>}
      <p className="faint" style={{ marginBottom: 14 }}>
        {rows.length} article{rows.length === 1 ? "" : "s"} · {published} published ·{" "}
        <a href={`/help/${s.workspaceId}/articles`} target="_blank" rel="noopener" style={{ color: "var(--accent-text)", fontWeight: 600 }}>Open the help centre</a>
      </p>
      {rows.length === 0 ? (
        <div className="card">
          <Empty icon="file" title={q ? "No articles match" : "No articles yet"} sub={q ? "Try other words." : "Write answers to the questions you get most."}>
            {!q && <Link href="/app/kb/new" className="btn btn-primary"><Icon name="plus" size={16} /> Write the first article</Link>}
          </Empty>
        </div>
      ) : (
        <div className="stack">
          {[...groups].map(([cat, list]) => (
            <section key={cat} className="card" style={{ overflow: "hidden" }}>
              <h2 className="kb-cat">{cat} <span className="faint">{list.length}</span></h2>
              {list.map((a) => {
                const votes = a.helpful_yes + a.helpful_no;
                return (
                  <Link key={a.id} href={`/app/kb/${a.id}`} className="kb-row">
                    <span style={{ minWidth: 0 }}>
                      <strong className="t-subject">{a.title}</strong>
                      <span className="faint kb-meta">Updated {ago(a.updated_at)}{a.author_name ? ` · ${a.author_name}` : ""}</span>
                    </span>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="faint hide-sm">{a.views} views</span>
                      {votes > 0 && <span className="faint hide-sm">{Math.round((a.helpful_yes / votes) * 100)}% helpful</span>}
                      {a.published ? <span className="badge badge-ok">Published</span> : <span className="badge">Draft</span>}
                    </span>
                  </Link>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
