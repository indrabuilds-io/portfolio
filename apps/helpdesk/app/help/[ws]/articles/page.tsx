import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { excerpt } from "@/lib/kb-match.ts";
import { listArticles } from "@/lib/kb.ts";
import { workspaceForForm } from "@/lib/tickets.ts";

export const metadata = { title: "Help centre" };

export default async function HelpCentre({ params, searchParams }: {
  params: Promise<{ ws: string }>; searchParams: Promise<{ q?: string }>;
}) {
  await auth.ready();
  const ws = await workspaceForForm((await params).ws);
  if (!ws) notFound();
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const rows = await listArticles(ws.id, { q, publishedOnly: true });
  const groups = new Map<string, typeof rows>();
  for (const a of rows) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
  return (
    <main id="main" tabIndex={-1} className="pub">
      <div className="help-wrap stack" style={{ gap: 22 }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="row"><BrandMark brand={brand} /><strong>{ws.name} help centre</strong></div>
          <Link href={`/help/${ws.id}`} className="btn btn-primary btn-sm"><Icon name="mail" size={14} /> Contact support</Link>
        </div>
        <div className="card card-pad stack">
          <h1 style={{ fontSize: 30 }}>How can we help?</h1>
          <form action={`/help/${ws.id}/articles`} className="search-box" role="search" style={{ width: "100%" }}>
            <Icon name="search" />
            <input className="input" type="search" name="q" defaultValue={q} placeholder="Search help articles" aria-label="Search help articles" />
          </form>
        </div>
        {rows.length === 0 ? (
          <div className="card card-pad stack" style={{ textAlign: "center", justifyItems: "center" }}>
            <h2 style={{ fontSize: 18 }}>{q ? `No articles match “${q}”` : "No articles yet"}</h2>
            <p className="muted">Our team is happy to help directly.</p>
            <Link href={`/help/${ws.id}`} className="btn btn-primary">Send us a request</Link>
          </div>
        ) : (
          [...groups].map(([cat, list]) => (
            <section key={cat} className="stack" style={{ gap: 10 }}>
              <h2 style={{ fontSize: 17 }}>{cat}</h2>
              <div className="card" style={{ overflow: "hidden" }}>
                {list.map((a) => (
                  <Link key={a.id} href={`/help/${ws.id}/articles/${a.slug}`} className="kb-row">
                    <span style={{ minWidth: 0 }}>
                      <strong className="t-subject">{a.title}</strong>
                      <span className="faint kb-meta">{excerpt(a.body, 120)}</span>
                    </span>
                    <Icon name="arrowRight" size={16} />
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </main>
  );
}
