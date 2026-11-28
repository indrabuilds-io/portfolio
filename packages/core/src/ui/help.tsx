import type { ReactNode } from "react";
import type { Session } from "../auth.ts";
import { SHARED_LIMITS, readmeNotes } from "../product-notes.ts";
import { Icon } from "./icons.tsx";
import { PageHead, portfolioUrl, type Brand } from "./shell.tsx";
import { SHORTCUTS } from "./shortcuts.ts";

/** Per-app help text, kept in each app's lib/brand.ts. */
export type HelpContent = { start: string[]; faq: { q: string; a: string }[] };

/** Troubleshooting that is true for every app (it all comes from packages/core). */
export const SHARED_FAQ: { q: string; a: string }[] = [
  { q: "My demo data is gone", a: "Demo workspaces are private and reset after 24 hours. Start a new demo, or create a free account to keep your data." },
  { q: "It says I have view-only access", a: "Viewers can look but not change anything. Ask an owner or admin to change your role on the Account page." },
  { q: "Sign-in asks me to wait", a: "After 8 attempts for one email in 15 minutes, sign-in pauses for a while. Use “Forgot password” if you are unsure of it." },
  { q: "An AI feature says it used the built-in method", a: "Claude is optional. Without a key, at the spending limit, or when switched off, a free built-in method answers instead, and the screen says so." },
  { q: "Something went wrong on a page", a: "The error page shows a reference code. Send it with the feedback form below, with what you were doing." },
];

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d));
const KIND = { idea: "Idea", problem: "Problem", praise: "Liked" } as const;

/** The /app/help page of every app (G2b): quick start, what's new, shortcuts, troubleshooting, limits, contact and feedback. */
export function HelpView({ app, brand, help, session, feedbackForm, mine, onboardingAgain }: {
  app: string; brand: Brand; help: HelpContent; session: Session; feedbackForm: ReactNode; onboardingAgain?: ReactNode;
  mine: { kind: keyof typeof KIND; message: string; created_at: Date }[];
}) {
  const notes = readmeNotes[app];
  const sections = [["start", "Quick start"], ["new", "What's new"], ["keys", "Keyboard shortcuts"], ["faq", "Troubleshooting"], ["limits", "Known limits"], ["contact", "Contact and feedback"]];
  return (
    <>
      <PageHead title="Help" sub={`How ${brand.name} works, what changed lately, and how to reach the developer.`} />
      <nav className="help-toc" aria-label="Help sections">
        {sections.map(([id, t]) => <a key={id} href={`#${id}`} >{t}</a>)}
      </nav>
      <div className="help">
        <section id="start" className="card card-pad stack" aria-labelledby="h-start">
          <h2 id="h-start">Quick start</h2>
          <ol className="help-steps">{help.start.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="faint" style={{ margin: 0 }}>Tip: press <kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd> anywhere to search and jump.</p>
          {onboardingAgain}
        </section>

        <section id="new" className="card card-pad stack" aria-labelledby="h-new">
          <h2 id="h-new">What&apos;s new</h2>
          {notes?.changelog.length ? (
            <ul className="help-log">
              {notes.changelog.slice(0, 6).map((c) => (
                <li key={c.version}><span className="badge">v{c.version}</span> <span className="faint">{c.date}</span><p>{c.text}</p></li>
              ))}
            </ul>
          ) : <p className="faint">No release notes yet.</p>}
        </section>

        <section id="keys" className="card card-pad stack" aria-labelledby="h-keys">
          <h2 id="h-keys">Keyboard shortcuts</h2>
          <table className="table" aria-label="Keyboard shortcuts list">
            <tbody>{SHORTCUTS.map((s) => <tr key={s.text}><td style={{ whiteSpace: "nowrap" }}>{s.keys.map((k) => <kbd key={k} className="kbd">{k}</kbd>)}</td><td>{s.text}</td></tr>)}</tbody>
          </table>
        </section>

        <section id="faq" className="card card-pad stack" aria-labelledby="h-faq">
          <h2 id="h-faq">Troubleshooting</h2>
          <div className="help-faq">
            {[...help.faq, ...SHARED_FAQ].map((f) => (
              <details key={f.q}><summary>{f.q}</summary><p className="muted">{f.a}</p></details>
            ))}
          </div>
        </section>

        <section id="limits" className="card card-pad stack" aria-labelledby="h-limits">
          <h2 id="h-limits">Known limits</h2>
          <p className="muted" style={{ margin: 0 }}>Said plainly, so nothing surprises you.</p>
          <ul className="help-list">{[...(notes?.limits ?? []), ...SHARED_LIMITS].map((l) => <li key={l}>{l}</li>)}</ul>
        </section>

        <section id="contact" className="card card-pad stack" aria-labelledby="h-contact">
          <h2 id="h-contact">Contact and feedback</h2>
          <p className="muted" style={{ margin: 0 }}>
            {brand.name} is one of 11 apps in a developer portfolio. Problems, ideas and things you liked all help — they go straight to the developer.
            {" "}<a href={portfolioUrl()} className="nowrap-link">See the portfolio <Icon name="external" size={12} /></a>
          </p>
          {feedbackForm}
          {!session.isDemo && mine.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <h3 style={{ fontSize: 15, margin: "6px 0 0" }}>Your feedback</h3>
              <ul className="help-list" aria-label="Your feedback">
                {mine.map((m, i) => <li key={i}><strong>{KIND[m.kind]}</strong> · <span className="faint">{when(m.created_at)}</span> — {m.message}</li>)}
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
