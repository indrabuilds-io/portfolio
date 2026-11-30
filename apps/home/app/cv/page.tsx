import type { CSSProperties } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { CvNav } from "@/components/cv-nav.tsx";
import { Nav } from "@/components/site.tsx";
import { facts } from "@/lib/facts.ts";
import { products } from "@/lib/products.ts";
import { appUrl, capabilities, coreStack, cv, profile } from "@/lib/profile.ts";

export const metadata = { title: `CV · ${profile.name}` };

/** A one-page CV built from the same facts as the site. Sections without content are left out. */
export default function CvPage() {
  // Contact pills: every web address is a link that opens in a new tab; the email opens the mail app.
  const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const links = [
    profile.site && { label: "Portfolio", text: short(profile.site), href: profile.site },
    profile.email && { label: "Email", text: profile.email, href: `mailto:${profile.email}` },
    profile.github && { label: "GitHub", text: short(profile.github), href: profile.github },
    profile.linkedin && { label: "LinkedIn", text: short(profile.linkedin), href: profile.linkedin },
  ].filter((x): x is { label: string; text: string; href: string } => !!x);
  const flagships = products.filter((p) => p.featured);
  const others = products.filter((p) => !p.featured);
  const where = (p: (typeof products)[number]) => {
    const u = appUrl(p.slug, p.port);
    return /localhost/.test(u) ? "" : ` · ${u.replace(/^https?:\/\//, "")}`;
  };
  return (
    <>
      <div className="no-print"><Nav /></div>
      <main id="main" tabIndex={-1} className="l-wrap cv-wrap">
        <div className="cv-layout">
        <CvNav />
        <article className="card cv pro" aria-label="Curriculum vitae">
          <header className="pro-head">
            <span className="me-avatar pro-avatar" aria-hidden="true">{profile.name[0]}</span>
            <div className="pro-id">
              <h1>{profile.name}</h1>
              <p className="pro-role">{cv.headline}</p>
            </div>
            <ul className="pro-contact">
              <li>{cv.location}</li>
              {links.map((l) => (
                <li key={l.label}>
                  {l.label}:{" "}
                  {l.href.startsWith("mailto:")
                    ? <a href={l.href} className="pro-contact-link">{l.text}</a>
                    : <a href={l.href} target="_blank" rel="noopener" className="pro-contact-link">{l.text}</a>}
                </li>
              ))}
            </ul>
          </header>
          <div className="pro-one">
            <section id="cv-profile"><h2>Profile</h2><p className="pro-summary">{cv.summary}</p><p className="pro-tagline">{cv.tagline}</p></section>
            <section aria-label="Portfolio in numbers">
              <dl className="one-nums">
                <div><dd>11</dd><dt>Products shipped</dt></div>
                <div><dd>{facts.totals.tables}</dd><dt>Database tables</dt></div>
                <div><dd>{facts.totals.e2e + facts.totals.unit}</dd><dt>Automated tests</dt></div>
                <div><dd>11 / 11</dd><dt>Live demos</dt></div>
              </dl>
            </section>
            <section id="cv-skills">
              <h2>Skills</h2>
              <div className="one-skill-row"><span className="one-label">Expertise</span><ul className="pro-tags" aria-label="Expertise">{cv.expertise.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div className="one-skill-row"><span className="one-label">Core stack</span><ul className="pro-tags" aria-label="Core">{coreStack.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div className="one-skill-row"><span className="one-label">Capabilities</span><ul className="one-caps" aria-label="Demonstrated">{capabilities.filter((c) => !coreStack.includes(c.name)).map((c) => <li key={c.name}>{c.name}</li>)}</ul></div>
            </section>
            {cv.experience.length > 0 && (
              <section><h2>Experience</h2>{cv.experience.map((e) => (
                <div key={e.role + e.org} className="cv-item"><p><strong>{e.role}</strong>, {e.org} <span className="faint">· {e.period}</span></p><ul>{e.points.map((x) => <li key={x}>{x}</li>)}</ul></div>
              ))}</section>
            )}
            <section id="cv-flagship" aria-label="Flagship projects">
              <h2>Flagship projects</h2>
              <div className="one-flag">
                {flagships.map((p) => {
                  const f = facts.apps[p.slug]!;
                  return (
                    <a key={p.slug} href={appUrl(p.slug, p.port)} target="_blank" rel="noopener" className="cv-item cvf cv-link" style={{ "--ca": p.accent } as CSSProperties}>
                      <div className="cvf-body">
                        <div className="cvf-head">
                          <span className="cvf-ic" aria-hidden="true"><Icon name={p.icon} size={20} /></span>
                          <span className="cvf-title"><strong>{p.name}</strong><span>{p.category}{where(p)}</span></span>
                        </div>
                        <p className="cvf-desc">{p.short}</p>
                        <p className="cvf-sig"><Icon name="sparkles" size={13} /> {p.signature.name}</p>
                        <ul className="cvf-chips">
                          <li>{f.tables.length} tables</li><li>{f.e2e + f.unit} tests</li>{p.tech.slice(0, 3).map((t) => <li key={t}>{t}</li>)}
                        </ul>
                        <span className="cvf-demo">Live demo <Icon name="external" size={13} /></span>
                      </div>
                      <div className="cvf-shot" aria-hidden="true">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/${p.slug}.png`} alt="" width={1440} height={900} loading="lazy" />
                      </div>
                    </a>
                  );
                })}
              </div>
            </section>
            <section id="cv-other" aria-label="Other projects">
              <h2>Other projects</h2>
              <div className="pro-minis one-minis">
                {others.map((p) => (
                  <a key={p.slug} href={appUrl(p.slug, p.port)} target="_blank" rel="noopener" className="cv-item pro-mini cv-link">
                    <strong>{p.name}</strong><span>{p.category} · {p.signature.name}{where(p)}</span>
                    <span className="cv-demo cv-demo-sm">Live demo <Icon name="external" size={12} /></span>
                    <span className="cv-arrow" aria-hidden="true"><Icon name="arrowRight" size={15} /></span>
                  </a>
                ))}
              </div>
            </section>
            {cv.impact.length > 0 && (
              <section><h2>Verified impact</h2><ul>{cv.impact.map((x) => <li key={x}>{x}</li>)}</ul></section>
            )}
            <div className="one-foot">
              {cv.education.length > 0 && (
                <section><h2>Education</h2>{cv.education.map((e) => <p key={e.title}><strong>{e.title}</strong> · {e.place} · {e.period}</p>)}</section>
              )}
              <section id="cv-languages"><h2>Languages</h2><p>{cv.languages.join(", ")}</p></section>
            </div>
            <section id="cv-work" className="cv-work" aria-labelledby="cv-work-h">
              <div>
                <h3 id="cv-work-h">{cv.workWithMe.title}</h3>
                <p>{cv.workWithMe.text}</p>
              </div>
              <a href={`mailto:${cv.workWithMe.email}`} className="cv-work-mail"><Icon name="mail" size={16} /> <span>Email: {cv.workWithMe.email}</span></a>
            </section>
          </div>
        </article>
        </div>
      </main>
    </>
  );
}
