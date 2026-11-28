import Link from "next/link";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { profile } from "@/lib/profile.ts";

const LINKS: [string, string][] = [
  ["/#products", "Products"],
  ["/#engineering", "Engineering"],
  ["/#case-studies", "Case studies"],
  ["/#about", "About"],
  ["/cv", "Resume"],
  ["/#contact", "Contact"],
];

/**
 * Site navigation (UI/UX plan, homepage section 01): name, the main sections, GitHub when it is published, one primary
 * action. On phones the links move into a menu (a <details> element, so it works without JavaScript).
 */
export function Nav() {
  return (
    <header className="l-nav site-nav">
      <Link href="/" className="site-brand">
        <span className="me-avatar me-sm" aria-hidden="true">{profile.name[0]}</span>
        <span>{profile.name}</span>
      </Link>
      <nav className="site-links" aria-label="Sections">
        {LINKS.map(([href, label]) => <Link key={href} href={href} className="site-link">{label}</Link>)}
        {profile.github && <a href={profile.github} className="site-link"><Icon name="github" size={15} /> GitHub</a>}
      </nav>
      <div className="row" style={{ gap: 6 }}>
        <ThemeToggle />
        <Link href="/#featured" className="btn btn-primary btn-sm site-cta">Explore my work</Link>
        <details className="site-menu">
          <summary className="btn btn-ghost btn-icon" aria-label="Menu"><Icon name="list" /></summary>
          <nav className="site-menu-panel card" aria-label="Menu">
            {LINKS.map(([href, label]) => <Link key={href} href={href} className="site-menu-link">{label}</Link>)}
            {profile.github && <a href={profile.github} className="site-menu-link">GitHub</a>}
          </nav>
        </details>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="l-foot site-foot">
      <span>© {new Date().getFullYear()} {profile.name} · {profile.role}</span>
      <span className="faint">One domain · 11 independent products</span>
    </footer>
  );
}
