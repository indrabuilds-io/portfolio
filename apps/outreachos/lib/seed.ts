import "server-only";
import type { Sql } from "@p10/core/db.ts";
import { fingerprint, parseJobPosting } from "./job-parse.ts";

/**
 * Demo workspace: the candidate is a full-stack developer whose evidence is the 10 portfolio apps.
 * Companies in the sample jobs are made up; any likeness to a real company is accidental.
 */
const port = (p: number) => `http://localhost:${p}`;

export const PROJECTS: [name: string, description: string, url: string, tech: string[]][] = [
  ["DocuDesk", "Document hub: PDF and DOCX upload, full-text search, versions, share links and questions answered from your files with citations.", port(9801), ["Next.js", "TypeScript", "PostgreSQL", "LLM / AI APIs", "Testing", "Playwright"]],
  ["HelpDesk Lite", "Support inbox with SLAs, customer profiles, a public help centre, AI ticket insights and escalation rules.", port(9802), ["Next.js", "React", "TypeScript", "PostgreSQL", "LLM / AI APIs", "Playwright"]],
  ["TeamBoard", "Project management: drag-and-drop board, dependencies, milestones, calendar and timeline views, next-best-action ranking.", port(9803), ["Next.js", "React", "TypeScript", "PostgreSQL", "Testing", "Playwright"]],
  ["ClientSpace", "Client portal with private spaces, file sharing both ways and approvals with versions.", port(9804), ["Next.js", "TypeScript", "PostgreSQL", "Auth & security"]],
  ["BookFlow", "Appointment booking with availability rules, time zones, double-booking prevention and calendar files.", port(9805), ["Next.js", "TypeScript", "PostgreSQL", "Testing"]],
  ["StockPilot", "Inventory: products, stock movements, low-stock alerts and purchase orders.", port(9806), ["Next.js", "TypeScript", "PostgreSQL"]],
  ["DataClean Studio", "Import CSV or Excel, find and fix bad rows with a repeatable recipe, export clean data.", port(9807), ["Next.js", "TypeScript", "Testing"]],
  ["InvoiceFlow", "Invoices, expenses, PDF export and payment tracking.", port(9808), ["Next.js", "TypeScript", "PostgreSQL"]],
  ["BugBoard", "Bug tracking with pasted screenshots, AI triage and a fix → verify flow.", port(9809), ["Next.js", "React", "TypeScript", "PostgreSQL", "LLM / AI APIs"]],
  ["FormForge", "Form builder with live preview, public links, analytics and AI summaries of answers.", port(9810), ["Next.js", "React", "TypeScript", "PostgreSQL", "LLM / AI APIs"]],
];

const SKILLS: [name: string, level: "learning" | "working" | "strong", evidence: string][] = [
  ["TypeScript", "strong", "All 10 portfolio apps are written in strict TypeScript."],
  ["React", "strong", "React 19 front ends in all 10 apps (forms, drag and drop, live previews)."],
  ["Next.js", "strong", "Next.js 16 app router, server actions and route handlers in all 10 apps."],
  ["PostgreSQL", "strong", "Schemas, migrations, full-text search, row locking (BookFlow, BugBoard), JSONB (FormForge)."],
  ["Node.js", "working", "Server code and scripts for all apps."],
  ["HTML & CSS", "strong", "Hand-written responsive CSS and light/dark themes."],
  ["Testing", "strong", "Playwright end-to-end suites and Vitest unit tests for every app."],
  ["Playwright", "strong", "Browser test suite per app, run before every release."],
  ["LLM / AI APIs", "working", "Claude API features in DocuDesk, HelpDesk, BugBoard, FormForge and TeamBoard, each with a free built-in fallback."],
  ["Auth & security", "working", "Own password hashing (scrypt), sessions, file type checks from bytes, rate limits."],
  ["REST APIs", "working", "Route handlers for files, exports and public links."],
  ["Git", "working", "Version control for the whole portfolio."],
  ["Supabase", "learning", "Planned for hosting the database and file storage."],
  ["Docker", "learning", "Not used in a project yet."],
];

// Sample postings with different location rules, so eligibility checks (next stage) have real text to read.
const JOBS: [daysAgo: number, url: string, text: string][] = [
  [1, "https://careers.example.com/brightwave/full-stack", `Full-Stack Engineer at Brightwave
Location: Remote (worldwide)
Salary: $70k – $95k per year

Brightwave is hiring a full-stack engineer to build our customer dashboard. We hire anywhere in the world as full-time contractors.
You have 2+ years of experience with TypeScript, React and Next.js, Node.js and PostgreSQL.
Nice to have: LLM APIs (OpenAI or Anthropic) and Playwright tests. We use Docker and GitHub Actions.`],
  [2, "https://careers.example.com/kestrel/frontend", `Junior Frontend Developer — Kestrel Apps
Location: Remote, US only
We can only hire people authorised to work in the United States. Must overlap 9am–5pm Eastern.
Work with React, TypeScript and Tailwind CSS. 1+ years of experience.`],
  [3, "https://careers.example.com/orbitly/ai-engineer", `AI Product Engineer at Orbitly
Location: Remote — India or APAC time zones
Salary: ₹24–32 LPA

Orbitly is looking for an engineer to ship AI features: retrieval-augmented generation, prompt design and evaluation.
Stack: Python, FastAPI, Next.js, PostgreSQL with vector search. 3+ years of experience.`],
  [5, "https://careers.example.com/northwind/backend", `Senior Backend Engineer at Northwind Labs
Location: Berlin, Germany (hybrid, 3 days in office)
5+ years of experience with Go or Java, Kubernetes, AWS and PostgreSQL. Relocation support available.`],
  [6, "https://careers.example.com/lumenly/react", `React Developer at Lumenly
Location: Remote (EMEA)
Contract, 6 months. React, TypeScript, REST APIs and accessibility (WCAG). 2-4 years experience.`],
  [4, "", `Remote Data Entry Assistant at Global Remote Solutions
Earn $2,000 per week from home, no experience needed!
A $99 training fee is required before you start. Payment is made in USDT crypto.
Message our HR team on Telegram only: @hr_global_jobs. Send your bank account details to get set up.
Limited spots available, act now.`],
  [9, "", `Web Developer at Pinecrest Studio
We are a small agency. Remote friendly.
WordPress, PHP and some JavaScript. Send your portfolio.`],
];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  await tx`insert into oo_profile (workspace_id, name, headline, location, timezone, years_experience, github_url, portfolio_url, summary)
    values (${ws.workspaceId}, 'Alex Morgan', 'Full-stack developer · Next.js, TypeScript, PostgreSQL, AI features',
      'India', 'IST (UTC+5:30), can overlap with Europe and US mornings', ${1.5}, 'https://github.com/your-username', ${port(9800)},
      'I build complete web apps: sign-in, a real database, file handling, tests and AI features with a free fallback. Ten live demos below.')`;
  for (const [name, level, evidence] of SKILLS) {
    await tx`insert into oo_skills (workspace_id, name, level, evidence) values (${ws.workspaceId}, ${name}, ${level}, ${evidence})`;
  }
  for (const [i, [name, description, url, tech]] of PROJECTS.entries()) {
    await tx`insert into oo_projects (workspace_id, name, description, live_url, github_url, tech, position)
      values (${ws.workspaceId}, ${name}, ${description}, ${url}, '', ${tech}, ${i})`;
  }
  const ids = new Map<string, string>();
  await tx`insert into oo_sources (workspace_id, name, url, kind, terms_checked, terms_note, checked_at)
    values (${ws.workspaceId}, 'Company careers pages', '', 'career_page', true, 'I copy single postings by hand for my own tracking. No automated access.', ${new Date(Date.now() - 5 * 86400_000)}),
      (${ws.workspaceId}, 'Remote jobs board (example)', 'https://jobs.example.com', 'job_board', false, '', null)`;
  for (const [daysAgo, url, text] of JOBS) {
    const j = parseJobPosting(text);
    const at = new Date(Date.now() - daysAgo * 86400_000);
    const [row] = await tx`insert into oo_jobs (workspace_id, title, company, location, remote, salary, seniority, min_years, skills, description,
        source_url, source, fingerprint, created_at, updated_at)
      values (${ws.workspaceId}, ${j.title}, ${j.company}, ${j.location}, ${j.remote}, ${j.salary}, ${j.seniority}, ${j.min_years},
        ${j.skills}, ${j.description}, ${url}, 'paste', ${fingerprint(j.company, j.title)}, ${at}, ${at}) returning id`;
    ids.set(j.company, row!.id as string);
  }
  const day = (n: number) => new Date(Date.now() + n * 86400_000);
  const iso = (n: number) => day(n).toISOString().slice(0, 10);
  // [company, moves as [from, to, days ago, note]]
  const MOVES: [string, [string | null, string, number, string][]][] = [
    ["Brightwave", [[null, "saved", 1, ""], ["saved", "applied", 0.5, "Applied on their careers page with the DocuDesk and HelpDesk demos."]]],
    ["Orbitly", [[null, "saved", 3, ""], ["saved", "applied", 2.5, "Referred by a former colleague."], ["applied", "interview", 1, "First call with the engineering manager on Thursday."]]],
    ["Kestrel Apps", [[null, "saved", 2, ""], ["saved", "rejected", 1.5, "US work authorisation required."]]],
  ];
  for (const [company, moves] of MOVES) {
    const id = ids.get(company)!;
    for (const [from, to, ago, note] of moves) {
      await tx`insert into oo_stage_history (workspace_id, job_id, from_stage, to_stage, note, at)
        values (${ws.workspaceId}, ${id}, ${from}, ${to}, ${note}, ${day(-ago)})`;
    }
    await tx`update oo_jobs set status = ${moves.at(-1)![1]}, updated_at = ${day(-moves.at(-1)![2])} where id = ${id}`;
  }
  const REMINDERS: [string, string, number, boolean][] = [
    ["Brightwave", "Follow up with Brightwave if there is no reply", 6, true],
    ["Orbitly", "Prepare a 2-minute walkthrough of DocuDesk's cited answers", 0, false],
    ["Orbitly", "Send a short thank-you note to Orbitly after the interview", -1, true],
  ];
  for (const [company, text, due, auto] of REMINDERS) {
    await tx`insert into oo_reminders (workspace_id, job_id, text, due_date, auto) values (${ws.workspaceId}, ${ids.get(company)!}, ${text}, ${iso(due)}, ${auto})`;
  }
  await tx`insert into oo_replies (workspace_id, job_id, body, kind, evidence, received_at)
    values (${ws.workspaceId}, ${ids.get("Orbitly")!}, ${"Hi Alex,\n\nThanks for your application. We'd like to invite you to an interview with our engineering manager. Could you book a slot this week?\n\nBest, Meera"},
      'interview', ${"We'd like to invite you to an interview with our engineering manager."}, ${day(-1.2)})`;
  const CONTACTS: [string, string, string, string, string][] = [
    ["Orbitly", "Meera Iyer", "Engineering manager", "meera@orbitly.example", "Interviewer for the first call. Interested in RAG evaluation."],
    ["Orbitly", "Sam Okoro", "Former colleague", "", "Made the referral."],
    ["Brightwave", "Jordan Lee", "Talent partner", "jordan@brightwave.example", ""],
  ];
  for (const [company, name, role, email, notes] of CONTACTS) {
    await tx`insert into oo_contacts (workspace_id, job_id, name, role, company, email, notes)
      values (${ws.workspaceId}, ${ids.get(company)!}, ${name}, ${role}, ${company}, ${email}, ${notes})`;
  }
}
