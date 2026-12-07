import type { CSSProperties } from "react";
import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SUITE } from "@p10/core/ui/shell.tsx";
import { ContactForm } from "@/components/contact.tsx";
import { FeedbackLink, demoVideo } from "@/components/extras.tsx";
import { Footer, Nav } from "@/components/site.tsx";
import { ProductTour } from "@/components/tour.tsx";
import { caseStudies } from "@/lib/case-studies.ts";
import { facts, factsDate } from "@/lib/facts.ts";
import { audience, buildSteps, featured, products, type Product } from "@/lib/products.ts";
import { about, appUrl, capabilities, coreStack, profile, repoUrl } from "@/lib/profile.ts";

const ABOUT_ICON = ["briefcase", "list", "sparkles", "check", "star", "bolt"] as const;
const ABOUT_TINT = ["#007aff", "#34c759", "#af52de", "#ff9500", "#ff2d55", "#5856d6"]; // iOS system colours
const STEP_TINT = ["#007aff", "#5856d6", "#af52de", "#ff2d55", "#34c759", "#ff9500", "#30b0c7", "#ffcc00"]; // iOS system colours
const FRONT = ["TypeScript", "JavaScript", "React 19", "Next.js 16", "Responsive, accessible UI"];
const BACK = ["Backend and API development", "PostgreSQL", "Database design", "Authentication and authorization", "REST APIs and webhooks"];
const CAP_GROUPS = [
  { title: "Frontend", icon: "eye" as const, tint: "#007aff", match: (n: string) => FRONT.includes(n) },
  { title: "Backend & data", icon: "grid" as const, tint: "#34c759", match: (n: string) => BACK.includes(n) },
  { title: "AI & quality", icon: "sparkles" as const, tint: "#af52de", match: (n: string) => !FRONT.includes(n) && !BACK.includes(n) },
];
const vars = (p: Product) => ({ "--ca": p.accent, "--cb": p.accent2 }) as CSSProperties;

/** part: "demo" = only the Live demo button, "more" = everything else (Case study, Code, video), omitted = all. */
function Links({ p, part }: { p: Product; part?: "demo" | "more" }) {
  const repo = repoUrl(p.slug);
  const video = p.featured ? demoVideo(p.slug) : null;
  return (
    <div className={`row${part ? ` links-${part}` : ""}`} style={{ gap: 8, flexWrap: "wrap" }}>
      {part !== "more" && <a href={appUrl(p.slug, p.port)} className="btn btn-primary btn-sm">Live demo <Icon name="external" size={14} /></a>}
      {part === "demo" ? null : <>
      {video && <a href={video.href} className="btn btn-sm">Watch the demo video <Icon name="external" size={14} /></a>}
      {p.caseStudy && <Link href={`/case-studies/${p.slug}`} className="btn btn-sm">Case study <Icon name="arrowRight" size={14} /></Link>}
      {repo ? <a href={repo} className="btn btn-sm"><Icon name="github" size={14} /> Code</a> : <span className="faint repo-note">Code on GitHub at launch</span>}
      </>}
    </div>
  );
}

/**
 * The portfolio home, laid out to the owner's UI/UX plan (part 3): navigation, hero, featured products, product tour,
 * all 11 products, how I build, engineering capabilities, case studies, about, technical proof, contact.
 * Every fact comes from lib/ (products, profile) or lib/facts.json (counted from the code); nothing is invented.
 */
export default function Home() {
  const t = facts.totals;
  const contacts = [
    profile.email && { href: `mailto:${profile.email}`, label: "Email", icon: "mail" as const },
    profile.github && { href: profile.github, label: "GitHub", icon: "github" as const },
    profile.linkedin && { href: profile.linkedin, label: "LinkedIn", icon: "briefcase" as const },
  ].filter(Boolean) as { href: string; label: string; icon: "mail" | "github" | "briefcase" }[];
  const others = products.filter((p) => !p.featured);
  const [a, b, c] = featured;

  return (
    <>
      <Nav />
      <main id="main" tabIndex={-1}>
        {/* ---------- Hero ---------- */}
        <section className="h-hero h-hero-c l-wrap" aria-label="Introduction">
          <div className="h-hero-text">
            <p className="eyebrow"><span className="me-avatar me-xs" aria-hidden="true">{profile.name[0]}</span> {profile.name} · {profile.role}</p>
            <h1>{profile.headline}</h1>
            <p className="lead">{profile.description}</p>
            <p className="h-claim">One Domain. 11 Independent Products.</p>
            <div className="row h-ctas">
              <a href="#featured" className="btn btn-primary btn-lg">Explore my work <Icon name="arrowRight" /></a>
              <Link href="/cv" className="btn btn-lg"><Icon name="file" /> Resume (CV)</Link>
              {contacts.filter((x) => x.label === "GitHub").map((x) => <a key={x.label} href={x.href} className="btn btn-lg"><Icon name={x.icon} /> GitHub</a>)}
            </div>
            <div className="h-ticker">
              <div className="h-ticker-track">
                <div className="chips h-stack" aria-label="Core stack">{coreStack.map((s) => <span key={s} className="chip">{s}</span>)}</div>
                <div className="chips h-stack" aria-hidden="true">{coreStack.map((s) => <span key={s} className="chip">{s}</span>)}</div>
              </div>
            </div>
          </div>
          <div className="h-visual">
            {[c, a, b].filter(Boolean).map((p, i) => (
              <a key={p!.slug} href={appUrl(p!.slug, p!.port)} target="_blank" rel="noopener" className={`h-shot h-shot-${i}`} aria-label={`Open the ${p!.name} live demo`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/${p!.slug}.png`} alt="" width={1440} height={900} loading="eager" />
                <span className="h-shot-go" aria-hidden="true">{p!.name} · Live demo <Icon name="arrowRight" size={14} /></span>
              </a>
            ))}
          </div>
        </section>
        <section className="l-wrap" aria-label="Portfolio in numbers">
          {/* iOS widget tiles: one frosted tile per number, each with its own system colour */}
          <div className="kpis">
            {([
              ["grid", "#0a84ff", 11, "independent products"],
              ["list", "#5e5ce6", t.tables, "database tables"],
              ["eye", "#ff9f0a", t.e2e, "browser test steps"],
              ["check", "#30d158", t.unit, "unit tests"],
            ] as const).map(([icon, tint, n, label]) => (
              <div key={label} className="kpi" style={{ "--tint": tint } as CSSProperties}>
                <span className="kpi-icon" aria-hidden="true"><Icon name={icon} size={18} /></span>
                <span className="kpi-text"><b>{n}</b><span className="kpi-label">{label}</span></span>
              </div>
            ))}
          </div>
          <p className="faint kpi-note">Counted from the code on {factsDate}. Every product has its own sign-in, data and a one-click demo.</p>
        </section>

        {/* ---------- Who it is for (stock photos, Unsplash licence; people shown are not customers) ---------- */}
        <section className="l-wrap h-section people-sec" aria-labelledby="ppl-h">
          <p className="h-kicker">Made for people</p>
          <h2 id="ppl-h" className="h-title">Software that makes work feel lighter</h2>
          <div className="people">
          {[
            { src: "/people/founders-37.webp", label: "Founders & startups", text: "From idea to a working product, fast" },
            { src: "/people/business.webp", label: "Small businesses", text: "Invoices, bookings and stock in one place" },
            { src: "/people/teams-18.webp", label: "Product & support teams", text: "Tasks, tickets and documents that explain themselves" },
          ].map((x) => (
            <figure key={x.label} className="people-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.src} alt="" width={900} height={600} loading="lazy" />
              <figcaption><strong>{x.label}</strong><span>{x.text}</span></figcaption>
            </figure>
          ))}
          </div>
          {/* Illustrative stock portraits (Unsplash licence): not customers, not testimonials. */}
          <div className="faces" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={n} src={`/people/face-${n}.webp`} alt="" width={160} height={160} loading="lazy" style={{ animationDelay: `${n * 0.6}s` }} />
            ))}
          </div>
          <p className="faces-line">Simple tools. Calm days. Happier teams.</p>
        </section>

        {/* ---------- Featured ---------- */}
        <section id="featured" className="h-section l-wrap" aria-labelledby="feat-h">
          <p className="h-kicker">Featured</p>
          <h2 id="feat-h" className="h-title">Four flagship products</h2>
          <p className="h-sub">Open any demo with sample data. No sign-up needed.</p>
          <div className="stack" style={{ gap: 28 }}>
            {featured.map((p, i) => (
              <article key={p.slug} className={`card feat ${i % 2 ? "feat-flip" : ""}`} style={vars(p)} aria-label={p.name}>
                <div className="feat-body">
                  <span className="cat"><Icon name={p.icon} size={14} /> {p.category}</span>
                  <h3 className="feat-name">{p.name}</h3>
                  <p className="feat-short">{p.short}</p>
                  {audience[p.slug] && (
                    <p className="feat-for">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/people/for-${p.slug === "outreachos" ? "outreachos-2" : p.slug}.webp`} alt="" width={40} height={40} loading="lazy" />
                      <span><b>Made for</b>{audience[p.slug]}</span>
                    </p>
                  )}
                  <p className="feat-sig"><Icon name="sparkles" size={15} /> {p.signature.name}</p>
                  <Links p={p} />
                  <details className="more feat-more">
                    <summary>Details <Icon name="chevronDown" size={14} /></summary>
                    <dl className="feat-facts">
                      <dt>Problem solved</dt><dd>{p.problem}</dd>
                      <dt>What people use today</dt><dd>{p.alternatives}</dd>
                      <dt>Key workflow</dt><dd><ol className="flow">{p.workflow.map((w) => <li key={w}>{w}</li>)}</ol></dd>
                      <dt>Signature capability</dt><dd><strong>{p.signature.name}.</strong> {p.signature.text}</dd>
                    </dl>
                    <div className="chips" style={{ justifyContent: "flex-start" }} aria-label="Technologies">{p.tech.map((s) => <span key={s} className="chip chip-sm">{s}</span>)}</div>
                  </details>
                </div>
                <div className="feat-shot">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/${p.slug}.png`} alt={`${p.name}: ${p.signature.name}`} width={1440} height={900} loading={i ? "lazy" : "eager"} />
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ---------- Product tour ---------- */}
        <section id="tour" className="h-section l-wrap" aria-labelledby="tour-h">
          <div className="suite-panel tour-dark">
          <p className="h-kicker">See it work</p>
          <h2 id="tour-h" className="h-title">A 30-second <span className="suite-grad">product tour.</span></h2>
          <p className="h-sub">Pick a product: its real screen and its main workflow, step by step.</p>
          <ProductTour items={featured.map((p) => ({ slug: p.slug, name: p.name, signature: `${p.signature.name}: ${p.signature.text}`, steps: p.workflow, demo: appUrl(p.slug, p.port) }))} />
          </div>
        </section>

        {/* ---------- All 11 ---------- */}
        <section id="products" className="h-section l-wrap" aria-labelledby="all-h">
          <p className="h-kicker">Products</p>
          <h2 id="all-h" className="h-title">All 11 products</h2>
          <p className="h-sub">Tap an app to jump to it. Every one opens a live demo.</p>
          <nav className="dock" aria-label="Jump to a product">
            {[...featured, ...others].map((p) => (
              <a key={p.slug} href={`#p-${p.slug}`} className="dock-app" style={vars(p)}>
                <span className="dock-ic"><Icon name={p.icon} size={22} /></span>
                <span className="dock-name">{p.name.replace(/ (Lite|Studio)$/, "")}</span>
              </a>
            ))}
          </nav>
          <div className="grid cols-3 all-grid">
            {[...featured, ...others].map((p) => {
              const f = facts.apps[p.slug]!;
              return (
                <article key={p.slug} id={`p-${p.slug}`} className="card prod lift" style={vars(p)} aria-label={`${p.name} product`}>
                  <div className="prod-shot">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/suite/${p.slug}.webp`} alt={`${p.name} screen`} width={720} height={476} loading="lazy" />
                  </div>
                  <div className="prod-body">
                    <div className="prod-top">
                      <span className="app-icon"><Icon name={p.icon} size={18} /></span>
                      <div><h3>{p.name}</h3><span className="cat">{p.category}</span></div>
                    </div>
                    <p className="prod-short">{p.short}</p>
                    <p className="sig"><Icon name="sparkles" size={13} /> <strong>{p.signature.name}</strong></p>
                    <Links p={p} part="demo" />
                    <details className="more">
                      <summary>Details <Icon name="chevronDown" size={14} /></summary>
                      <Links p={p} part="more" />
                      <p className="sig-text">{p.signature.text}</p>
                      <p className="alt"><span>Instead of:</span> {p.alternatives}</p>
                      <p className="prod-facts faint">{f.tables.length} tables · {f.pages.length} screens · {f.e2e + f.unit} automated tests</p>
                    </details>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ---------- Engineering: how I build + capabilities ---------- */}
        <section id="engineering" className="h-section l-wrap" aria-labelledby="eng-h">
          <p className="h-kicker">Engineering</p>
          <h2 id="eng-h" className="h-title">How I build software</h2>
          <p className="h-sub">Eight calm steps, the same for every product.</p>
          <ol className="steps2" aria-label="How I build software">
            {buildSteps.map((s, i) => (
              <li key={s.title} className="step2" style={{ "--sc": STEP_TINT[i % STEP_TINT.length] } as CSSProperties}>
                <span className="step2-ic"><Icon name={s.icon} size={20} /></span>
                <span className="step2-n">Step {i + 1}</span>
                <strong>{s.title}</strong>
                <span className="step2-t">{s.text}</span>
              </li>
            ))}
          </ol>
          <div id="skills" className="skills-block">
            <h3 className="h-title-sm">Engineering capabilities</h3>
            <div className="cap-groups" aria-label="Capabilities">
              {CAP_GROUPS.map((g) => {
                const items = capabilities.filter((c) => g.match(c.name));
                return items.length ? (
                  <div key={g.title} className="cap-group" style={{ "--sc": g.tint } as CSSProperties}>
                    <div className="cap-group-head"><span className="cap-group-ic"><Icon name={g.icon} size={18} /></span><strong>{g.title}</strong></div>
                    <ul>{items.map((c) => <li key={c.name}><span className="cap-tick" aria-hidden="true"><Icon name="check" size={12} /></span>{c.name}</li>)}</ul>
                  </div>
                ) : null;
              })}
            </div>
            <details className="more caps-more">
              <summary>Where each one is used <Icon name="chevronDown" size={14} /></summary>
              <div className="grid caps">
                {capabilities.map((cap) => (
                  <div key={cap.name} className="cap"><strong>{cap.name}</strong><span className="muted">{cap.evidence}</span></div>
                ))}
              </div>
              <p className="faint" style={{ marginTop: 14, fontSize: 13 }}>Not listed yet on purpose: Tailwind CSS (these apps use plain CSS), deployment and public Git history. They are added when the code goes public.</p>
            </details>
          </div>
        </section>

        {/* ---------- Case studies ---------- */}
        <section id="case-studies" className="h-section l-wrap" aria-labelledby="cs-h">
          <p className="h-kicker">Case studies</p>
          <h2 id="cs-h" className="h-title">How the flagships were built</h2>
          <p className="h-sub">Problem, architecture, database, decisions, testing and real bugs.</p>
          <div className="grid cols-2">
            {caseStudies.map((cs) => {
              const p = products.find((x) => x.slug === cs.slug)!;
              return (
                <Link key={cs.slug} href={`/case-studies/${cs.slug}`} className="card cs-card lift" style={vars(p)}>
                  <div className="cs-text">
                    <span className="app-icon"><Icon name={p.icon} size={18} /></span>
                    <strong style={{ fontSize: 19 }}>{p.name}</strong>
                    <span className="muted" style={{ fontSize: 14 }}>{cs.intro}</span>
                    <span className="cs-more">Read the case study <Icon name="arrowRight" size={14} /></span>
                  </div>
                  <div className="cs-shot" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/${p.slug}.png`} alt="" width={1440} height={900} loading="lazy" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ---------- About ---------- */}
        <section id="about" className="h-section l-wrap" aria-labelledby="ab-h">
          <p className="h-kicker">About</p>
          <h2 id="ab-h" className="h-title">The developer behind it</h2>
          <div className="about-grid">
            <div className="card me-card">
              <span className="me-avatar me-xl" aria-hidden="true">{profile.name[0]}</span>
              <strong className="me-name">{profile.name}</strong>
              <span className="muted">{profile.role}</span>
              <span className="faint me-loc">{profile.location}</span>
              <Link href="/cv" className="btn btn-primary"><Icon name="file" /> Resume (CV)</Link>
            </div>
            <div className="card ios-list">
              {about.map((x, i) => (
                <details key={x.title} className="ios-row" open={i === 0}>
                  <summary>
                    <span className="ios-ic" style={{ background: ABOUT_TINT[i % ABOUT_TINT.length] }}><Icon name={ABOUT_ICON[i % ABOUT_ICON.length]!} size={16} /></span>
                    <h3>{x.title}</h3>
                    <Icon name="chevronDown" size={16} />
                  </summary>
                  <p>{x.text}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- The suite: every app as an App Store card (same cards as the app landing pages) ---------- */}
        <section id="suite" className="h-section l-wrap" aria-labelledby="suite-h">
          {/* A dark iOS panel, so the suite stands apart from the light Proof section below it. */}
          <div className="suite-panel">
          <p className="h-kicker">The suite</p>
          <h2 id="suite-h" className="h-title">All 11 apps, <span className="suite-grad">one tap away.</span></h2>
          <p className="suite-sub">Each one opens with its own private sample data.</p>
          <ul className="lx-suite lx-suite-all">
            {SUITE.map((a) => (
              <li key={a.slug} className="reveal">
                <a href={appUrl(a.slug, a.port)} className="lx-suite-card" style={{ "--a": a.accent, "--a2": a.accent2 } as CSSProperties}>
                  <span className="lx-suite-shot" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/suite/${a.slug}.webp`} alt="" width={720} height={476} loading="lazy" />
                  </span>
                  <span className="lx-suite-meta">
                    <span className="lx-suite-ic"><Icon name={a.icon} size={20} /></span>
                    <span className="lx-suite-name"><strong>{a.name}</strong><span>{a.category}</span></span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          </div>
        </section>

        {/* ---------- Technical proof ---------- */}
        <section id="proof" className="h-section l-wrap" aria-labelledby="proof-h">
          <p className="h-kicker">Proof</p>
          <h2 id="proof-h" className="h-title">Check the work yourself</h2>
          <div className="grid cols-4 proof">
            <div className="card proof-tile"><Icon name="check" size={18} /><strong>{t.e2e + t.unit} tests</strong><span className="faint">{t.e2e} browser steps · {t.unit} unit tests</span></div>
            <div className="card proof-tile"><Icon name="file" size={18} /><strong>Architecture docs</strong><span className="faint">README, security, operations and decision records in the repository</span></div>
            <div className="card proof-tile"><Icon name="github" size={18} /><strong>Source code</strong><span className="faint">{profile.repo ? <a href={profile.repo} className="strong-link">Open the repository</a> : "Published on GitHub at launch"}</span></div>
            <div className="card proof-tile"><Icon name="bolt" size={18} /><strong>Live demos</strong><span className="faint">Every product above opens with sample data</span></div>
          </div>
        </section>

        {/* ---------- Contact ---------- */}
        <section id="contact" className="h-section l-wrap" aria-labelledby="ct-h">
          <div className="card contact contact-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="contact-bg" src="/people/together.webp" alt="" width={1200} height={900} loading="lazy" />
            <div className="contact-glass">
            <h2 id="ct-h" className="h-title" style={{ margin: 0 }}>Let&apos;s build something together</h2>
            <p className="muted" style={{ fontSize: 17, margin: 0 }}>Open to remote full-stack roles. {profile.location}.</p>
            <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
              {contacts.map((x) => <a key={x.label} href={x.href} className="btn btn-lg"><Icon name={x.icon} /> {x.label}</a>)}
              <Link href="/cv" className="btn btn-primary btn-lg"><Icon name="file" /> CV</Link>
            </div>
            {!contacts.length && <p className="faint" style={{ margin: 0 }}>Email, GitHub and LinkedIn links are published at launch.</p>}
            <div className="contact-form-wrap"><ContactForm email={profile.email} /></div>
            </div>
          </div>
        </section>

        <section id="feedback" className="h-section l-wrap" aria-labelledby="fb-h" style={{ paddingTop: 0 }}>
          <div className="card card-pad feedback">
            <div className="stack" style={{ gap: 4 }}>
              <h2 id="fb-h" style={{ fontSize: 20, margin: 0 }}>Tried a demo? Tell me what was unclear.</h2>
              <p className="muted" style={{ margin: 0 }}>What you looked at, what made sense, and what was confusing or missing.</p>
            </div>
            <FeedbackLink about="portfolio home page" className="btn btn-primary" />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
