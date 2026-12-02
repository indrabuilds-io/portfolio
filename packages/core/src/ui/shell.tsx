import Link from "next/link";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";
import type { Session } from "../auth.ts";
import { AuthForm, NavLinks, ScrollRegions, ShowcaseAutoplay, SideToggle, SubmitButton, ThemeToggle, type NavItem } from "./client.tsx";
import { CommandButton, CommandCentre, type CommandProps } from "./command.tsx";
import { formatWhen } from "../prefs-rules.ts";
import { Icon, type IconName } from "./icons.tsx";

export type Brand = { name: string; icon: IconName; accent: string; accent2: string; tagline: string };

export const portfolioUrl = () => process.env.P10_PORTFOLIO_URL ?? "http://localhost:9800";

/** Root <html> with the app's accent colours and the saved light/dark choice (no script needed). */
export async function RootHtml({ brand, children }: { brand: Brand; children: ReactNode }) {
  const t = (await cookies()).get("theme")?.value;
  const theme = t === "light" || t === "dark" ? t : undefined;
  const style = { "--accent": brand.accent, "--accent-2": brand.accent2 } as CSSProperties;
  return (
    <html lang="en" data-theme={theme} style={style}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
      </body>
    </html>
  );
}

export function BrandMark({ brand, size = 32 }: { brand: Brand; size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }}>
      <Icon name={brand.icon} size={Math.round(size * 0.55)} />
    </span>
  );
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export async function AppShell({
  brand,
  nav,
  session,
  signOut,
  command,
  bell,
  children,
}: {
  brand: Brand;
  nav: NavItem[];
  session: Session;
  signOut: () => Promise<void>;
  /** Ctrl+K command centre (G2). Leave out to hide it (e.g. when the `command_centre` flag is off). */
  command?: Omit<CommandProps, "nav">;
  /** Unread count for apps using the shared notifications (G2e): shows a bell linking to /app/notifications. */
  bell?: number;
  children: ReactNode;
}) {
  const bellLabel = (n: number) => (n ? `Notifications, ${n} unread` : "Notifications");
  // The side menu can be hidden on desktop; the choice is a cookie so the page renders right with no flash.
  const sideClosed = (await cookies()).get("side")?.value === "closed";
  return (
    <>
      <div className="mobile-top">
        <Link href="/app" className="row" style={{ fontWeight: 700 }}>
          <BrandMark brand={brand} size={28} />
          {brand.name}
        </Link>
        <div className="row">
          {command && <CommandButton />}
          {bell !== undefined && (
            <Link href="/app/notifications" className="btn btn-ghost btn-icon bell-mobile" aria-label={bellLabel(bell)} title="Notifications">
              <Icon name="bell" />{bell > 0 && <span className="bell-count" aria-hidden="true">{bell > 99 ? "99+" : bell}</span>}
            </Link>
          )}
          <ThemeToggle />
          <form action={signOut}>
            <button className="btn btn-ghost btn-icon" aria-label="Sign out" title="Sign out">
              <Icon name="logout" />
            </button>
          </form>
        </div>
      </div>
      <ScrollRegions />
      <nav className="mobile-nav" aria-label="Sections">
        <NavLinks items={nav} />
      </nav>
      <div className="shell" data-side={sideClosed ? "closed" : undefined}>
        <SideToggle mode="open" />
        <aside className="side" id="side-menu" inert={sideClosed || undefined}>
          <div className="side-head">
            <Link href="/app" className="brand">
              <BrandMark brand={brand} />
              {brand.name}
            </Link>
            <SideToggle mode="close" />
          </div>
          {command && <CommandCentre {...command} nav={nav} />}
          <nav aria-label="Main" className="stack" style={{ gap: 2 }}>
            <NavLinks items={nav} />
          </nav>
          <div className="side-foot">
            <div className="who">
              <span className="avatar">{initials(session.name)}</span>
              <div style={{ minWidth: 0 }}>
                <div className="who-name">{session.name}</div>
                <div className="who-sub">{session.workspaceName}</div>
              </div>
            </div>
            {bell !== undefined && (
              <Link href="/app/notifications" className="btn btn-ghost side-account">
                <Icon name="bell" /> Notifications{bell > 0 && <><span className="bell-count">{bell > 99 ? "99+" : bell}</span><span className="sr-only"> unread</span></>}
              </Link>
            )}
            <Link href="/app/account" className="btn btn-ghost side-account"><Icon name="settings" /> Account</Link>
            <Link href="/app/help" className="btn btn-ghost side-account"><Icon name="chat" /> Help and feedback</Link>
            <div className="row" style={{ gap: 4 }}>
              <ThemeToggle />
              <form action={signOut} style={{ flex: 1 }}>
                <button className="btn btn-ghost" style={{ width: "100%", justifyContent: "flex-start" }}>
                  <Icon name="logout" /> Sign out
                </button>
              </form>
            </div>
          </div>
        </aside>
        <main className="main" id="main" tabIndex={-1}>
          {session.isDemo && (
            <div className="demo-bar">
              <Icon name="eye" size={15} />
              Private demo with sample data · resets after 24 hours
              <a href={portfolioUrl()}>See all 11 apps</a>
            </div>
          )}
          {session.role === "viewer" && (
            <div className="demo-bar" role="note">
              <Icon name="eye" size={15} />
              View-only access · ask an owner or admin if you need to make changes
            </div>
          )}
          {children}
        </main>
      </div>
    </>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="toolbar">{children}</div>}
    </header>
  );
}

export function Empty({ icon, title, sub, children }: { icon: IconName; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={24} /></span>
      <h3 style={{ fontSize: 18 }}>{title}</h3>
      {sub && <p className="muted">{sub}</p>}
      {children}
    </div>
  );
}

type AuthAction = (
  prev: { error?: string; values?: Record<string, string> } | undefined,
  fd: FormData,
) => Promise<{ error?: string; values?: Record<string, string> } | undefined>;

export function AuthPage({
  brand,
  mode,
  action,
  demo,
}: {
  brand: Brand;
  mode: "login" | "signup";
  action: AuthAction;
  demo: () => Promise<void>;
}) {
  return (
    <main className="auth-wrap" id="main" tabIndex={-1}>
      <div className="card auth-card">
        <Link href="/" className="row" style={{ fontWeight: 700 }}>
          <BrandMark brand={brand} />
          {brand.name}
        </Link>
        <div>
          <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
          <p className="muted" style={{ marginTop: 4 }}>{brand.tagline}</p>
        </div>
        <AuthForm mode={mode} action={action} />
        <div className="divider">or</div>
        <form action={demo}>
          <SubmitButton className="btn btn-lg" pending="Opening demo…">
            <Icon name="eye" /> Try the live demo
          </SubmitButton>
        </form>
        <p className="faint" style={{ textAlign: "center" }}>
          {mode === "login" ? (
            <>New here? <Link href="/signup" style={{ color: "var(--accent-text)", fontWeight: 600 }}>Create an account</Link></>
          ) : (
            <>Have an account? <Link href="/login" style={{ color: "var(--accent-text)", fontWeight: 600 }}>Sign in</Link></>
          )}
        </p>
      </div>
    </main>
  );
}

/** The account page every app shows at /app/account: details, data download, activity, deletion. */
export function AccountView({ session, activity, deleteForm, labels, team, security, ai, prefs, timeZone = null }: {
  session: Session; activity: { action: string; detail: string; created_at: Date }[]; deleteForm: ReactNode; labels: Record<string, string>;
  team?: ReactNode; security?: ReactNode; ai?: ReactNode; prefs?: ReactNode; timeZone?: string | null;
}) {
  const when = (d: Date) => formatWhen(d, timeZone);
  return (
    <>
      <PageHead title="Account" sub="Your details, your data, and how to leave." />
      <div className="grid cols-2 account-grid">
        <section className="card card-pad stack" aria-label="Your details">
          <h2 style={{ fontSize: 16 }}>Your details</h2>
          <dl className="acct-dl">
            <dt>Name</dt><dd>{session.name}</dd>
            <dt>Email</dt><dd>{session.isDemo ? "Demo account" : session.email}</dd>
            <dt>Workspace</dt><dd>{session.workspaceName}</dd>
            <dt>Role</dt><dd style={{ textTransform: "capitalize" }}>{session.role}</dd>
          </dl>
        </section>
        <section className="card card-pad stack" aria-label="Your data">
          <h2 style={{ fontSize: 16 }}>Your data</h2>
          <p className="muted" style={{ margin: 0 }}>Download everything stored for your workspace as one JSON file. Secrets such as passwords and link tokens are left out.</p>
          <div><a href="/api/account/export" className="btn"><Icon name="download" size={15} /> Download my data</a></div>
        </section>
        <section className="card card-pad stack" aria-label="Account activity">
          <h2 style={{ fontSize: 16 }}>Recent account activity</h2>
          {activity.length === 0 ? <p className="faint" style={{ margin: 0 }}>Nothing recorded yet.</p> : (
            <ul className="acct-log">
              {activity.map((a, i) => <li key={i}><span>{labels[a.action] ?? a.action}{a.detail ? ` · ${a.detail}` : ""}</span><span className="faint">{when(a.created_at)}</span></li>)}
            </ul>
          )}
        </section>
        {prefs}
        {team}
        {security}
        {ai}
        <section className="card card-pad stack danger-zone" aria-label="Delete account">
          <h2 style={{ fontSize: 16 }}>Delete account</h2>
          <p className="muted" style={{ margin: 0 }}>Deletes your account. Workspaces where you are the only member are deleted with all their data and files. This cannot be undone.</p>
          {deleteForm}
        </section>
      </div>
    </>
  );
}

export type Feature = { icon: IconName; title: string; text: string };
export type Faq = { q: string; a: string };
/** Landing cards show one short sentence (5-second rule); the full text stays in the app's help and README. */
const firstSentence = (t: string) => { const m = /^(.+?[.!?])(\s|$)/.exec(t.trim()); return m ? m[1]! : t; };

export type TourItem = { src: string; title: string; text: string; /** The same page on a phone; defaults to <src>-phone.jpg. */ phone?: string };
/** The 11 apps of the portfolio, for the "More apps" row (same order and colours as the portfolio home page). */
export const SUITE: { slug: string; name: string; category: string; icon: IconName; accent: string; accent2: string; port: number }[] = [
  { slug: "docudesk", category: "Documents", name: "DocuDesk", icon: "file", accent: "#2e6aff", accent2: "#7a5cff", port: 9801 },
  { slug: "helpdesk", category: "Customer support", name: "HelpDesk Lite", icon: "chat", accent: "#0ea5e9", accent2: "#6366f1", port: 9802 },
  { slug: "teamboard", category: "Projects", name: "TeamBoard", icon: "grid", accent: "#8b5cf6", accent2: "#ec4899", port: 9803 },
  { slug: "outreachos", category: "Job search", name: "OutreachOS", icon: "briefcase", accent: "#0d9488", accent2: "#2563eb", port: 9811 },
  { slug: "clientspace", category: "Client portal", name: "ClientSpace", icon: "users", accent: "#0f766e", accent2: "#22c55e", port: 9804 },
  { slug: "bookflow", category: "Bookings", name: "BookFlow", icon: "clock", accent: "#f97316", accent2: "#ef4444", port: 9805 },
  { slug: "stockpilot", category: "Inventory", name: "StockPilot", icon: "tag", accent: "#16a34a", accent2: "#0891b2", port: 9806 },
  { slug: "dataclean", category: "Data cleaning", name: "DataClean Studio", icon: "bolt", accent: "#db2777", accent2: "#f59e0b", port: 9807 },
  { slug: "invoiceflow", category: "Invoicing", name: "InvoiceFlow", icon: "mail", accent: "#4f46e5", accent2: "#06b6d4", port: 9808 },
  { slug: "bugboard", category: "Bug tracking", name: "BugBoard", icon: "bug", accent: "#dc2626", accent2: "#f97316", port: 9809 },
  { slug: "formforge", category: "Forms", name: "FormForge", icon: "list", accent: "#7c3aed", accent2: "#2563eb", port: 9810 },
];
/** Another app's address: its own env var, else <slug>.<portfolio domain> when live, else its local port. */
function siblingUrl(slug: string, port: number) {
  const own = process.env[`P10_URL_${slug.toUpperCase()}`];
  if (own) return own;
  try {
    const u = new URL(portfolioUrl());
    if (!/^(localhost|127\.)/.test(u.hostname)) return `${u.protocol}//${slug}.${u.hostname.replace(/^www\./, "")}`;
  } catch {}
  return `http://localhost:${port}`;
}

const NUMBER_WORDS: Record<number, string> = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six" };
/** The privacy points every app shares, short enough to read at a glance. */
const TRUST_SHARED: { icon: IconName; title: string; text: string }[] = [
  { icon: "users", title: "Your own workspace", text: "Roles for owners, admins, members and viewers." },
  { icon: "clock", title: "Activity history", text: "Important changes are recorded." },
  { icon: "download", title: "Your data, your call", text: "Download it all, or delete your account." },
];

/**
 * Public landing page shared by all 11 apps (UI/UX plan part 4), short and point-to-point so it is understood in seconds:
 * hero → who it is for → how it works → features → AI with you in control → trust & privacy → honest pricing → FAQ → final CTA.
 * Trust and FAQ come from each app's own help content and product notes, so nothing here is invented.
 */
export function Landing({
  brand,
  headline,
  highlight,
  sub,
  shot,
  features,
  stack,
  demo,
  signedIn,
  forWho = [],
  steps = [],
  ai,
  trust = [],
  faq = [],
  photos = [],
  tour = [],
  phoneShot,
}: {
  brand: Brand;
  headline: string;
  highlight: string;
  sub: string;
  shot?: string;
  features: Feature[];
  stack: string[];
  demo: () => Promise<void>;
  signedIn: boolean;
  /** Up to 3 short "for …" chips under the hero. */
  forWho?: string[];
  /** 3–4 very short steps of the main workflow. */
  steps?: string[];
  /** What the AI does, and what stays with the person. */
  ai?: { does: string; you: string };
  /** App-specific privacy points (the shared ones are always shown). */
  trust?: string[];
  faq?: Faq[];
  /** Real-life photos (in the app's public folder): the first fills the picture band, the second a features tile. */
  photos?: string[];
  /** 2–3 more real app screens, each with a short title and one line. */
  tour?: TourItem[];
  /** The app on a phone (390 px wide screenshot). */
  phoneShot?: string;
}) {
  // The hero button keeps its name ("Try the live demo"); the closing one differs so each has a unique name.
  const demoButton = (label = "Try the live demo") => (
    <form action={demo}>
      <SubmitButton className="btn btn-primary btn-lg" pending="Opening demo…">
        {label} <Icon name="arrowRight" />
      </SubmitButton>
    </form>
  );
  return (
    <>
      <header className="l-nav">
        <Link href="/" className="row" style={{ fontWeight: 700, fontSize: 17 }}>
          <BrandMark brand={brand} />
          {brand.name}
        </Link>
        <nav className="l-links" aria-label="Page sections">
          <a href="#how" className="site-link">How it works</a>
          <a href="#features" className="site-link">Features</a>
          <a href="#trust" className="site-link">Privacy</a>
          {faq.length > 0 && <a href="#faq" className="site-link">FAQ</a>}
        </nav>
        <div className="row" style={{ gap: 6 }}>
          <a href={portfolioUrl()} className="btn btn-ghost hide-sm">All apps</a>
          <ThemeToggle />
          {signedIn ? (
            <Link href="/app" className="btn btn-primary btn-sm">Open app</Link>
          ) : (
            <Link href="/login" className="btn btn-sm">Sign in</Link>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <section className="hero l-wrap">
          <span className="badge badge-accent"><Icon name="sparkles" size={14} /> {brand.tagline}</span>
          <h1>
            {headline} <span className="grad-text">{highlight}</span>
          </h1>
          <p className="hero-sub">{sub}</p>
          <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
            {demoButton()}
            <Link href="/signup" className="btn btn-lg">Create free account</Link>
          </div>
          <p className="faint">No sign-up needed for the demo · your own private sample workspace</p>
          {forWho.length > 0 && (
            <ul className="for-who" aria-label="Who it is for">
              {forWho.map((w) => <li key={w}><Icon name="users" size={14} /> {w}</li>)}
            </ul>
          )}
          {shot && (
            <div className="hero-shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shot} alt={`${brand.name} app screen`} width={2160} height={1350} />
            </div>
          )}
        </section>

        {photos[0] && forWho.length > 0 && (
          <section className="lx-band l-wrap" aria-label="Who it is made for">
            <figure className="lx-photo reveal">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos[0]} alt="" width={1600} height={900} loading="lazy" />
              <figcaption><span>Made for</span><strong>{forWho.map((w) => <span key={w} className="lx-who">{w}</span>)}</strong></figcaption>
            </figure>
          </section>
        )}

        {steps.length > 0 && (
          <section id="how" className="lx-section l-wrap" aria-labelledby="how-h">
            <p className="lx-eyebrow">How it works</p>
            <h2 id="how-h" className="lx-title">{NUMBER_WORDS[steps.length] ?? steps.length} simple steps.</h2>
            <ol className="lx-steps">
              {steps.map((st, n) => (
                <li key={st} className="reveal"><span className="lx-num">{String(n + 1).padStart(2, "0")}</span><span className="lx-step">{st}</span></li>
              ))}
            </ol>
          </section>
        )}

        <section id="features" className="lx-section l-wrap" aria-labelledby="feat-h">
          <p className="lx-eyebrow">Features</p>
          <h2 id="feat-h" className="lx-title">Everything you need. <span className="lx-dim">Nothing you don’t.</span></h2>
          <div className="lx-bento">
            {features.map((f, i) => {
              if (i === 0 && shot) {
                return (
                  <article key={f.title} className="lx-tile lx-tile-shot reveal">
                    <div className="lx-tile-text">
                      <span className="lx-ic"><Icon name={f.icon} size={22} /></span>
                      <h3>{f.title}</h3>
                      <p>{firstSentence(f.text)}</p>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <div className="lx-shot-crop"><img src={shot} alt="" width={2160} height={1350} loading="lazy" /></div>
                  </article>
                );
              }
              if (i === 1 && photos[1]) {
                return (
                  <article key={f.title} className="lx-tile lx-tile-photo reveal">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photos[1]} alt="" width={1200} height={900} loading="lazy" />
                    <div className="lx-tile-cap"><h3>{f.title}</h3><p>{firstSentence(f.text)}</p></div>
                  </article>
                );
              }
              const rest = features.length - 2;
              const span = i === 0 ? 8 : i === 1 ? 4 : rest > 0 && rest <= 4 && 12 % rest === 0 ? 12 / rest : 4;
              return (
                <article key={f.title} className="lx-tile reveal" style={{ gridColumn: `span ${span}` }}>
                  <span className="lx-ic"><Icon name={f.icon} size={22} /></span>
                  <h3>{f.title}</h3>
                  <p>{firstSentence(f.text)}</p>
                </article>
              );
            })}
          </div>
        </section>

        {tour.length > 0 && (
          <section id="tour" className="lx-section l-wrap" aria-labelledby="tour-h">
            <p className="lx-eyebrow">Take a look</p>
            <h2 id="tour-h" className="lx-title">A closer look.</h2>
            {/* One large showcase of the app; the three tabs below switch the picture (radio inputs, no script). */}
            <div className="lx-show reveal">
              {tour.slice(0, 3).map((t, n) => (
                <input key={t.src} type="radio" name="lx-show" id={`lx-show-${n}`} className="lx-show-in" defaultChecked={n === 0} aria-label={t.title} />
              ))}
              {/* Tabs first, right under the heading; the chosen screen below them. */}
              <div className="lx-show-tabs">
                {tour.slice(0, 3).map((t, n) => (
                  <label key={t.src} htmlFor={`lx-show-${n}`} className="lx-show-tab">
                    <strong>{t.title}</strong>
                    <span className="lx-show-bar" aria-hidden="true" />
                  </label>
                ))}
              </div>
              {/* One short line for the chosen tab, like an iOS caption. */}
              <p className="lx-show-cap">
                {tour.slice(0, 3).map((t) => <span key={t.src}>{t.text}</span>)}
              </p>
              <div className="lx-show-stage">
                {/* A Mac-style window: traffic lights and an address pill, then the app screen. */}
                <div className="lx-show-window">
                  <div className="lx-show-chrome" aria-hidden="true">
                    <span className="lx-show-dots"><i /><i /><i /></span>
                    <span className="lx-show-url"><Icon name="shield" size={11} />{brand.name}</span>
                  </div>
                  <div className="lx-show-view">
                    {tour.slice(0, 3).map((t, n) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={t.src} src={t.src} alt={`${brand.name}: ${t.title}`} width={2160} height={1350} loading={n === 0 ? "eager" : "lazy"} className="lx-show-img" />
                    ))}
                  </div>
                </div>
              </div>
              <ShowcaseAutoplay name="lx-show" ms={2000} />
            </div>
          </section>
        )}

        {ai && (
          <section className="lx-section l-wrap" aria-labelledby="ai-h">
            <div className="lx-ai reveal">
              <span className="lx-ai-glow" aria-hidden="true" />
              <p className="lx-eyebrow">Built-in AI</p>
              <h2 id="ai-h" className="lx-title">AI helps. <span className="lx-grad">You decide.</span></h2>
              <div className="lx-ai-cols">
                <div><Icon name="sparkles" size={22} /><h3>What the AI does</h3><p>{ai.does}</p></div>
                <div><Icon name="check" size={22} /><h3>What stays with you</h3><p>{ai.you}</p></div>
              </div>
              <p className="lx-ai-note">Works without an AI key too: a built-in method is used, and it says so.</p>
            </div>
          </section>
        )}

        {shot && phoneShot && (
          <section className="lx-section l-wrap" aria-labelledby="dev-h">
            <p className="lx-eyebrow">Anywhere</p>
            <h2 id="dev-h" className="lx-title">On every screen.</h2>
            <p className="lx-lead">Desk or phone, the same clean app.</p>
            <div className="lx-devices reveal" aria-hidden="true">
              <span className="lx-devices-glow" />
              <div className="lx-laptop">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div className="lx-laptop-screen"><img src={shot} alt="" width={2160} height={1350} loading="lazy" /></div>
                <div className="lx-laptop-base" />
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <div className="lx-iphone"><img src={phoneShot} alt="" width={1170} height={2532} loading="lazy" /></div>
            </div>
          </section>
        )}

        <section id="trust" className="lx-section l-wrap" aria-labelledby="trust-h">
          <div className="lx-trust-head reveal">
            <span className="lx-shield" aria-hidden="true"><Icon name="shield" size={30} /></span>
            <h2 id="trust-h" className="lx-title">Private by default.</h2>
            {trust.length > 0 && <p className="lx-lead">{trust.join(" ")}</p>}
          </div>
          <ul className="lx-trust">
            {TRUST_SHARED.map((t) => (
              <li key={t.title} className="reveal"><span className="lx-trust-ic"><Icon name={t.icon} size={20} /></span><strong>{t.title}</strong><span>{t.text}</span></li>
            ))}
          </ul>
          <p className="lx-free"><strong>Free to try.</strong> The demo needs no account. This is a portfolio product, so there are no paid plans.</p>
        </section>

        {faq.length > 0 && (
          <section id="faq" className="lx-section l-wrap" aria-labelledby="faq-h">
            <p className="lx-eyebrow">FAQ</p>
            <h2 id="faq-h" className="lx-title">Questions? <span className="lx-dim">Answers.</span></h2>
            <div className="faq lx-faq">
              {faq.slice(0, 6).map((f) => (
                <details key={f.q}><summary>{f.q}</summary><p className="muted">{f.a}</p></details>
              ))}
            </div>
          </section>
        )}

        <section className="lx-section l-wrap" aria-label="Get started">
          <div className="lx-cta reveal">
            <h2>See {brand.name} with real sample data.</h2>
            <p>One click. Your own private demo.</p>
            {demoButton("Open the live demo")}
            {shot && (
              <div className="lx-cta-shot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot} alt="" width={2160} height={1350} loading="lazy" />
              </div>
            )}
          </div>
        </section>

        <section className="lx-section l-wrap" aria-labelledby="more-h">
          <p className="lx-eyebrow">The suite</p>
          <h2 id="more-h" className="lx-title">More apps like this.</h2>
          {/* App Store style: a preview of each app on its own colours, then icon, name and what it is for. */}
          <ul className="lx-suite">
            {SUITE.filter((a) => a.name !== brand.name).map((a) => {
              const url = siblingUrl(a.slug, a.port);
              return (
                <li key={a.slug} className="reveal">
                  <a href={url} className="lx-suite-card" style={{ "--a": a.accent, "--a2": a.accent2 } as CSSProperties}>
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
              );
            })}
          </ul>
        </section>

        <section className="lx-stack l-wrap" aria-labelledby="stack-h">
          <h2 id="stack-h">Built with</h2>
          <p>{stack.join("  ·  ")}</p>
        </section>
      </main>
      <footer className="l-foot">
        {brand.name} is one of 11 apps in my developer portfolio · <a href={portfolioUrl()} style={{ fontWeight: 600 }}>See them all</a>
      </footer>
    </>
  );
}
