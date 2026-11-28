import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ArticleBody } from "@/components/article-body.tsx";
import { HelpfulVote } from "@/components/kb-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { publicArticle, suggestArticles } from "@/lib/kb.ts";
import { workspaceForForm } from "@/lib/tickets.ts";

type Props = { params: Promise<{ ws: string; slug: string }> };

export const metadata = { title: "Help article" };

export default async function HelpArticle({ params }: Props) {
  await auth.ready();
  const p = await params;
  const ws = await workspaceForForm(p.ws);
  if (!ws) notFound();
  const a = await publicArticle(ws.id, p.slug);
  if (!a) notFound();
  const related = (await suggestArticles(ws.id, `${a.title} ${a.category}`, { publishedOnly: true, limit: 4 }))
    .filter((r) => r.slug !== a.slug).slice(0, 3);
  const updated = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(a.updated_at));
  return (
    <main id="main" tabIndex={-1} className="pub">
      <div className="help-wrap stack" style={{ gap: 18 }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="row"><BrandMark brand={brand} /><strong>{ws.name} help centre</strong></div>
          <Link href={`/help/${ws.id}/articles`} className="btn btn-ghost btn-sm"><Icon name="arrowLeft" size={14} /> All articles</Link>
        </div>
        <article className="card card-pad stack" style={{ gap: 16 }}>
          <p className="faint">{a.category} · Updated {updated}</p>
          <h1 style={{ fontSize: 28 }}>{a.title}</h1>
          <ArticleBody text={a.body} />
          <div className="kb-vote"><HelpfulVote ws={ws.id} slug={a.slug} /></div>
        </article>
        {related.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 16 }}>Related articles</h2>
            <div className="card" style={{ overflow: "hidden" }}>
              {related.map((r) => (
                <Link key={r.slug} href={`/help/${ws.id}/articles/${r.slug}`} className="kb-row">
                  <strong className="t-subject">{r.title}</strong><Icon name="arrowRight" size={16} />
                </Link>
              ))}
            </div>
          </section>
        )}
        <div className="card card-pad row between" style={{ flexWrap: "wrap", gap: 12 }}>
          <span className="muted">Didn&apos;t find what you need?</span>
          <Link href={`/help/${ws.id}`} className="btn btn-primary btn-sm"><Icon name="mail" size={14} /> Contact support</Link>
        </div>
      </div>
    </main>
  );
}
