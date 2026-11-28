import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { Footer, Nav } from "@/components/site.tsx";
import { DemoPlayer, FeedbackLink } from "@/components/extras.tsx";
import { SHARED_ARCHITECTURE, STAGES, caseStudies } from "@/lib/case-studies.ts";

type Stage = (typeof STAGES)[number];
import { facts, factsDate } from "@/lib/facts.ts";
import { products } from "@/lib/products.ts";
import { appUrl, profile, repoUrl } from "@/lib/profile.ts";

export const dynamicParams = false;
export function generateStaticParams() {
  return caseStudies.map((c) => ({ slug: c.slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const p = products.find((x) => x.slug === slug);
  return { title: p ? `${p.name} case study · ${profile.name}` : "Case study" };
}

const List = ({ items }: { items: string[] }) => <ul className="cs-list">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

export default async function CaseStudyPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const c = caseStudies.find((x) => x.slug === slug);
  const p = products.find((x) => x.slug === slug);
  if (!c || !p) notFound();
  const f = facts.apps[slug]!;
  const repo = repoUrl(slug);
  const body: Record<Stage, React.ReactNode> = {
    "Problem": <p>{c.problem}</p>,
    "Target users": <List items={c.users} />,
    "User pain points": <List items={c.pains} />,
    "Existing workflow limitations": <div className="stack" style={{ gap: 10 }}>
      <List items={c.limits} />
      <p className="muted"><strong>What people use today:</strong> {p.alternatives}</p>
    </div>,
    "Product solution": <p>{c.solution}</p>,
    "User journey": <ol className="cs-list cs-steps">{c.journey.map((x) => <li key={x}>{x}</li>)}</ol>,
    "Technical architecture": <div className="stack" style={{ gap: 10 }}>
      <p style={{ margin: 0 }}><strong>Shared by all 11 products</strong></p><List items={SHARED_ARCHITECTURE} />
      <p style={{ margin: 0 }}><strong>Specific to {p.name}</strong></p><List items={c.architecture} />
    </div>,
    "Database design": <div className="stack" style={{ gap: 10 }}>
      <p style={{ margin: 0 }}>{c.database}</p>
      <p className="faint" style={{ margin: 0 }}>{f.tables.length} tables, read from the migrations in the code:</p>
      <div className="tables">
        {f.tables.map((t) => (
          <details key={t.name} className="tbl">
            <summary><span className="mono">{t.name}</span> <span className="faint">{t.columns.length} columns</span></summary>
            <p className="mono faint" style={{ margin: "6px 0 0", fontSize: 12.5 }}>{t.columns.join(", ")}</p>
          </details>
        ))}
      </div>
    </div>,
    "API implementation": <div className="stack" style={{ gap: 10 }}>
      <p style={{ margin: 0 }}>{c.api}</p>
      <p className="faint" style={{ margin: 0 }}>{f.pages.length} screens and {f.api.length} route handler{f.api.length === 1 ? "" : "s"}, read from the code:</p>
      <div className="routes">{[...f.api.map((r) => `GET ${r}`), ...f.pages].map((r) => <code key={r}>{r}</code>)}</div>
    </div>,
    "Important technical decisions": <div className="decisions">{c.decisions.map((d) => <div key={d.title} className="card card-pad"><strong>{d.title}</strong><p className="muted" style={{ margin: "4px 0 0" }}>{d.why}</p></div>)}</div>,
    "Trade-offs": <div className="stack tradeoffs" style={{ gap: 10 }}>{c.tradeoffs.map((t) => <div key={t.choice} className="trade"><p><strong>{t.choice}</strong></p><p className="muted"><strong>Cost:</strong> {t.cost}</p></div>)}</div>,
    "AI capabilities": <List items={c.ai} />,
    "Security and permissions": <List items={c.security} />,
    "Testing": <div className="stack" style={{ gap: 10 }}>
      <div className="row test-nums" style={{ gap: 26, flexWrap: "wrap" }}>
        <div className="kpi"><b>{f.e2e}</b><span>browser test steps</span></div>
        <div className="kpi"><b>{f.unit}</b><span>unit tests in {f.unitFiles} files</span></div>
        <div className="kpi"><b>{f.lines.toLocaleString("en")}</b><span>lines of app code</span></div>
      </div>
      <p style={{ margin: 0 }}>{c.testing}</p>
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Counted from the code on {factsDate}.</p>
    </div>,
    "Challenges and debugging": <div className="stack" style={{ gap: 10 }}>{c.challenges.map((x) => <div key={x.problem} className="bug"><p style={{ margin: 0 }}><strong>Bug:</strong> {x.problem}</p><p className="muted" style={{ margin: "4px 0 0" }}><strong>Fix:</strong> {x.fix}</p></div>)}</div>,
    "Final outcome": <p>{c.outcome}</p>,
    "Evidence of results": <div className="stack" style={{ gap: 10 }}>
      <List items={[`Covered by ${f.e2e} browser test steps and ${f.unit} unit tests (counted from the code on ${factsDate}).`, ...c.evidence]} />
      <p className="muted"><strong>Usage numbers:</strong> none yet — the product is not public. Real numbers will be added after launch, never estimates.</p>
    </div>,
    "User feedback": <div className="stack" style={{ gap: 10 }}>
      {c.feedback.length ? c.feedback.map((x) => (
        <blockquote key={x.quote} className="quote"><p>“{x.quote}”</p><footer className="faint">— {x.who}{x.changed ? ` · What changed: ${x.changed}` : ""}</footer></blockquote>
      )) : <p className="muted">No outside users yet. Feedback from the first testers will be added here word for word, with what changed because of it.</p>}
      <div><FeedbackLink about={`${p.name} case study`} /></div>
    </div>,
    "Future improvements": <List items={c.future} />,
  };
  return (
    <>
      <Nav />
      <main id="main" tabIndex={-1} className="l-wrap cs" style={{ "--ca": p.accent, "--cb": p.accent2 } as CSSProperties}>
        <Link href="/#case-studies" className="btn btn-ghost btn-sm" style={{ marginTop: 20 }}><Icon name="arrowLeft" size={14} /> All case studies</Link>
        <header className="cs-head">
          <span className="cat"><Icon name={p.icon} size={14} /> {p.category} · Case study</span>
          <h1>{p.name}</h1>
          <p className="lead">{c.intro}</p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <a href={appUrl(p.slug, p.port)} className="btn btn-primary">Open the live demo <Icon name="external" size={15} /></a>
            {repo ? <a href={repo} className="btn"><Icon name="github" size={15} /> Code</a> : <span className="faint repo-note">Code on GitHub at launch</span>}
          </div>
          <DemoPlayer slug={p.slug} name={p.name} />
        </header>
        <div className="cs-layout">
          <nav className="cs-toc" aria-label="Case study sections">
            <ol>{STAGES.map((s, i) => <li key={s}><a href={`#s${i + 1}`}>{s}</a></li>)}</ol>
          </nav>
          <div className="cs-body">
            {STAGES.map((s, i) => (
              <section key={s} id={`s${i + 1}`} className="cs-sec" aria-labelledby={`h${i + 1}`}>
                <h2 id={`h${i + 1}`}><span className="cs-n">{i + 1}</span> {s}</h2>
                {body[s]}
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
