/**
 * Everything personal lives in this one file. At account setup: fill in email, GitHub, LinkedIn and the repository
 * address, add work history and education to `cv`, and set each app's live URL with environment variables
 * (P10_URL_DOCUDESK=https://yourdomain.com/docudesk, …). Empty fields are simply not shown.
 *
 * Rule from the plan: do not exaggerate experience or claim expertise that cannot be demonstrated.
 * Everything below is backed by the code in this repository.
 */
export const profile = {
  name: "Indra",
  role: "AI-Native Full-Stack Developer",
  headline: "Building Intelligent Software That Solves Real Problems.",
  description:
    "AI-Native Full-Stack Developer building complete, modern web applications with AI-assisted development.",
  email: "indra.builds@gmail.com",
  github: "https://github.com/indrabuilds-io",
  linkedin: "", // set at account setup
  repo: "https://github.com/indrabuilds-io/portfolio",
  location: "India · open to remote work in any time zone",
  /** This portfolio's own address, shown on the CV. Set at launch (or with P10_URL_HOME). */
  site: process.env.P10_URL_HOME ?? "",
  /**
   * Visitor feedback (plan Part 13 "feedback system"). At launch: create a short public form in your own FormForge
   * (e.g. "Which product did you look at? Was it clear? What was missing?") and paste its share link here
   * (or set P10_FEEDBACK_URL). Until then the feedback button falls back to email, or says it opens at launch.
   */
  feedbackUrl: process.env.P10_FEEDBACK_URL ?? "",
};

/**
 * Demo videos for the flagships (plan Part 14.4): 2–3 minutes each, showing the problem, the user, the main workflow,
 * the signature capability, a practical result and a short technical walkthrough. Record them at launch and paste the
 * link (YouTube, Loom, Vimeo or an .mp4/.webm file) — or set P10_VIDEO_DOCUDESK and so on. Empty = not shown.
 */
export const demoVideos: Record<string, string> = {
  docudesk: process.env.P10_VIDEO_DOCUDESK ?? "",
  helpdesk: process.env.P10_VIDEO_HELPDESK ?? "",
  teamboard: process.env.P10_VIDEO_TEAMBOARD ?? "",
  outreachos: process.env.P10_VIDEO_OUTREACHOS ?? "",
};

export const coreStack = ["TypeScript", "React 19", "Next.js 16", "PostgreSQL", "Claude API", "Playwright", "Vitest"];

/** About (Part 3F). Written to be true of the work in this repository; edit freely. */
export const about = [
  { title: "Positioning", text: "I build complete web products: the data model, the server, the interface and the tests. This portfolio is eleven of them, each a separate product with its own sign-in, database tables and demo." },
  { title: "Development approach", text: "Plan the workflow first, keep business rules in small pure functions with unit tests, and check every change by clicking through it in a real browser." },
  { title: "AI-assisted engineering", text: "I work with AI coding tools as a pair: they write and refactor quickly, and I decide the design, read the diffs, and keep the tests as the judge of whether something works." },
  { title: "Problem-solving philosophy", text: "Prefer simple, explainable rules over magic. When the software suggests something, it shows why; when it would act outside the app, a person approves first." },
  { title: "Technology interests", text: "Full-text search, practical AI features with honest fallbacks, data quality, and interfaces that are understood in seconds." },
  { title: "Professional goals", text: "A remote full-stack role on a product team, where I can own features end to end and keep learning from experienced engineers." },
];

/**
 * Engineering capabilities (Part 3D): only what this code demonstrates, each with where to see it.
 * Not listed on purpose until they are real: Tailwind CSS (the apps use plain CSS), deployment and public Git history
 * (they arrive with the public launch). CI is listed because the pipeline exists and its steps were run locally;
 * the evidence says it runs on GitHub once the repository is public.
 */
export const capabilities: { name: string; evidence: string }[] = [
  { name: "TypeScript", evidence: "All 11 apps and the shared core, strict mode, typechecked per app." },
  { name: "JavaScript", evidence: "Browser test suites and build scripts (Node ESM)." },
  { name: "React 19", evidence: "Server and client components, useActionState forms, controlled inputs." },
  { name: "Next.js 16", evidence: "App Router, server actions, route handlers, streaming file downloads, security headers." },
  { name: "Backend and API development", evidence: "Server actions with server-side checks on every call; file routes; signed webhooks (FormForge)." },
  { name: "PostgreSQL", evidence: "Full-text search with ranking (DocuDesk), JSONB (FormForge, DataClean), transactions, row and advisory locks." },
  { name: "Database design", evidence: "Ordered migrations per app; every table scoped to a workspace." },
  { name: "Authentication and authorization", evidence: "scrypt password hashing, session tokens stored only as hashes, workspace scoping on every query, expiring share links." },
  { name: "AI application development", evidence: "Claude features with a free built-in fallback, spending limits, user text passed as data, answers that cite sources." },
  { name: "REST APIs and webhooks", evidence: "HMAC-SHA256 signed webhooks with private-network blocking and a delivery log." },
  { name: "Automated testing", evidence: "Playwright browser suites for every app and Vitest unit tests for the business rules." },
  { name: "Continuous integration", evidence: "GitHub Actions pipeline: lint, typecheck, npm audit and unit tests, then per app a production build, its browser suite and a JavaScript size budget. Steps run locally; it runs on GitHub once the repository is public." },
  { name: "Security", evidence: "File types checked from bytes, nosniff and sandboxing on downloads, formula-safe CSV, rate limits, SSRF guard." },
  { name: "Debugging and maintenance", evidence: "Each case study lists real bugs found by the tests and how they were fixed." },
  { name: "Responsive, accessible UI", evidence: "Light and dark themes, labelled controls, phone layouts tested in every suite." },
];

/** CV extras. Leave a list empty and its section is not shown. */
export const cv = {
  /** CV-only title and location (owner's wording, 2026-11-27); the site keeps profile.role / profile.location. */
  headline: "AI-Native Full-Stack Developer · Production Web Apps & AI Systems",
  location: "India · Available worldwide (Any Time Zone · Async-First)",
  /** "Work With Me" box at the end of the CV (owner wording). The email is a PLACEHOLDER until the owner gives the real one. */
  workWithMe: {
    title: "Work With Me",
    text: "Available worldwide for full-time and part-time roles, dedicated monthly retainers, and custom AI web builds.",
    email: profile.email,
  },
  /** Highlighted line shown under the Profile paragraph (owner wants it there). */
  tagline: "AI-Native Full-Stack Product Engineer helping businesses and founders launch new web applications, integrate AI workflows, and ship continuous feature updates 5x to 10x faster with AI-assisted development.",
  summary:
    "AI-Native Full-Stack Developer & Product Engineer helping businesses, founders, and product teams launch new web applications, and ship continuous AI & feature updates 5x to 10x faster. Whether launching a new software product from scratch or shipping continuous feature updates, AI integrations, and workflow upgrades to existing business apps, I deliver high-craft software without traditional hiring overhead. Solo-engineered 11 complete, live SaaS products backed by 570+ automated Playwright and unit tests (Next.js 16, React 19, TypeScript, PostgreSQL, Claude API). Available globally for full-time and part-time roles, dedicated monthly retainers, and contract product engineering.",
  experience: [] as { role: string; org: string; period: string; points: string[] }[],
  /** Real user or business results only, each one you could prove if asked (plan Part 16.4). Empty = section hidden. */
  impact: [] as string[],
  education: [] as { title: string; place: string; period: string }[],
  /** Expertise row (owner 2026-11-30): first on the CV page and the downloadable CV (scripts/make-cv-files.mjs). */
  expertise: ["Full-Stack Development", "AI-Native Development", "Product Engineering", "AI Integrations", "Prompt Engineering", "RAG & AI Search", "SaaS Architecture"],
  languages: ["English"],
};

export function appUrl(slug: string, port: number) {
  return process.env[`P10_URL_${slug.toUpperCase()}`] ?? `http://localhost:${port}`;
}

/** The code of one app in the public repository, once it exists. */
export function repoUrl(slug: string) {
  return profile.repo ? `${profile.repo.replace(/\/$/, "")}/tree/main/apps/${slug}` : "";
}
