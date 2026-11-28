import type { IconName } from "@p10/core/ui/icons.tsx";

/**
 * The 11 products, written from what each app actually does (see docs/MASTER-PLAN-AUDIT.md).
 * Numbers (tables, pages, tests) are NOT typed here: they come from lib/facts.json, generated from the code.
 */
export type Product = {
  slug: string; name: string; category: string; icon: IconName; accent: string; accent2: string; port: number;
  short: string;
  problem: string;
  /** What people use for this today (plan Part 12.1 "competitive alternatives"): kinds of tools, no claims about named products. */
  alternatives: string;
  workflow: string[];
  signature: { name: string; text: string };
  highlights: string[];
  tech: string[];
  featured?: boolean;
  caseStudy?: boolean;
};

export const products: Product[] = [
  {
    slug: "docudesk", name: "DocuDesk", category: "Document management", icon: "file", accent: "#2e6aff", accent2: "#7a5cff", port: 9801,
    featured: true, caseStudy: true,
    short: "A document hub that reads PDFs and Word files, searches inside them and answers questions with the page it found the answer on.",
    problem: "Teams keep contracts, policies and reports as files nobody can search, so finding one clause means opening document after document.",
    alternatives: "Shared drives and email attachments, or large document-management suites that need set-up and training.",
    workflow: ["Upload a PDF, Word or text file", "Its text is read and indexed by page", "Search or ask a question", "Open the answer at the exact page"],
    signature: { name: "Answers with sources", text: "Questions are answered from your own files, and every answer cites the document and page it came from." },
    highlights: ["Ranked full-text search (PostgreSQL)", "Versions with line-by-line compare and restore", "Share links that expire", "Summary, key facts and type, marked “unverified” until checked"],
    tech: ["Next.js 16", "React 19", "TypeScript", "PostgreSQL full-text search", "File storage", "Claude API (optional)"],
  },
  {
    slug: "helpdesk", name: "HelpDesk Lite", category: "Customer support", icon: "chat", accent: "#0ea5e9", accent2: "#6366f1", port: 9802,
    featured: true, caseStudy: true,
    short: "A shared support inbox with customer history, a public help centre, reply drafts an agent reviews, and escalation of tickets that wait too long.",
    problem: "Small teams answer support from a shared mailbox: questions get missed, the same answer is typed again and again, and nobody sees which customers wait longest.",
    alternatives: "A shared mailbox or team chat, or full help-desk suites priced per agent.",
    workflow: ["Customer writes in (form or help centre)", "Ticket shows similar past tickets and matching help articles", "Agent sends a reviewed reply", "Overdue tickets escalate; the customer rates the answer"],
    signature: { name: "Resolution assistant", text: "Each ticket gets a summary, category and priority advice, similar solved tickets and a reply draft — nothing is sent without the agent." },
    highlights: ["Knowledge base + public help centre", "Customer profiles with full ticket history", "Escalation rules and in-app notifications", "Satisfaction ratings and quality overview"],
    tech: ["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Escalation rules", "Claude API (optional)"],
  },
  {
    slug: "teamboard", name: "TeamBoard", category: "Project management", icon: "grid", accent: "#8b5cf6", accent2: "#ec4899", port: 9803,
    featured: true, caseStudy: true,
    short: "Projects as a board, list, calendar or timeline, with dependencies, milestones and a personal “what should I do next” list that explains itself.",
    problem: "On busy projects people lose track of what matters today: blocked work hides in the board and deadlines slip quietly.",
    alternatives: "Spreadsheets and simple card boards, or heavy project tools that need someone to keep them up to date.",
    workflow: ["Plan tasks with dates, dependencies and milestones", "Each person opens “My next best action”", "Work moves across the board", "Health report shows risks before the deadline"],
    signature: { name: "My Next Best Action", text: "Open tasks ranked for each person with the reasons spelled out: late, due soon, priority, blocks others, already started." },
    highlights: ["Board, list, calendar and timeline views", "Dependencies with cycle checks and blocked flags", "Mentions, attachments, templates, repeating tasks", "Project health and deadline-risk report"],
    tech: ["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Drag and drop", "Claude API (optional)"],
  },
  {
    slug: "outreachos", name: "OutreachOS", category: "Career and job search", icon: "briefcase", accent: "#0d9488", accent2: "#2563eb", port: 9811,
    featured: true, caseStudy: true,
    short: "A remote job search run on evidence: who can apply from India, how well each job matches with live projects as proof, and a pipeline with drafts you approve.",
    problem: "Remote job posts rarely say clearly who may apply, and tailoring each application by hand takes hours.",
    alternatives: "Job boards plus a spreadsheet to track applications, and general AI writing tools for cover letters.",
    workflow: ["Paste a job post or import a list", "See eligibility with the sentence that proves it", "Check the match and the projects that prove each skill", "Track the application; approve drafts before using them"],
    signature: { name: "Eligibility with evidence", text: "Every “can apply from India” answer quotes the sentence it is based on; unclear posts say so instead of guessing." },
    highlights: ["Job match with required vs nice-to-have skills", "Pipeline, follow-up reminders and contacts", "Cover-letter drafts with a claims check", "Never sends or applies on its own"],
    tech: ["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Text parsing", "Unit-tested rules"],
  },
  {
    slug: "clientspace", name: "ClientSpace", category: "Client portal", icon: "users", accent: "#0f766e", accent2: "#22c55e", port: 9804,
    short: "A private space per client: files, approvals, milestones, file requests and tasks, shared through an expiring link.",
    problem: "Agencies chase clients over email for files and sign-offs, and clients never know how far along the project is.",
    alternatives: "Email threads and shared folders, or all-in-one agency suites.",
    workflow: ["Create a client space", "Share files and ask for files", "Client approves or comments from the link", "Progress hub shows milestones to the client"],
    signature: { name: "Client progress hub", text: "The client sees milestones, what they still owe and what waits for their approval — no account needed." },
    highlights: ["Approvals with reminders", "File requests from templates", "Links that expire", "Activity summary"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "File storage", "Permissions"],
  },
  {
    slug: "bookflow", name: "BookFlow", category: "Appointment booking", icon: "clock", accent: "#f97316", accent2: "#ef4444", port: 9805,
    short: "Online booking with staff hours, group sessions, a waitlist and customer self-service changes.",
    problem: "Booking by phone or chat wastes time, and last-minute cancellations leave empty slots nobody fills.",
    alternatives: "Phone calls and chat messages, or simple scheduling links without staff, group sessions or a waitlist.",
    workflow: ["Customer picks a service and a free time", "The least busy free staff member is chosen", "Customer can move or cancel within the rules", "A cancelled slot is offered to the waitlist"],
    signature: { name: "Smart availability", text: "Free times come from each person's own hours and existing bookings, in the customer's time zone." },
    highlights: ["Reschedule link and cancellation window", "No-show tracking", "Group sessions with capacity", "Messages queued until email is connected"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "Time zones (Intl)"],
  },
  {
    slug: "stockpilot", name: "StockPilot", category: "Inventory", icon: "tag", accent: "#16a34a", accent2: "#0891b2", port: 9806,
    short: "Inventory across locations with batches and expiry dates, stock counts and reorder planning based on real supplier lead times.",
    problem: "Small shops run out of best-sellers or order too late because nobody connects sales speed with how long suppliers take.",
    alternatives: "Spreadsheets, or the basic stock screen inside a shop's sales system.",
    workflow: ["Receive purchase orders with lot and expiry", "Ship orders (first-expiring first)", "Count stock and apply differences", "Reorder planner says what to order and by when"],
    signature: { name: "Reorder planning", text: "Order-by dates and suggested quantities from sales speed and each supplier's actual delivery time, with the reasons shown." },
    highlights: ["Locations and transfers", "Batches, expiry and returns", "Blind stock counts", "Unusual-change alerts and supplier on-time share"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "Row locking"],
  },
  {
    slug: "dataclean", name: "DataClean Studio", category: "Data cleaning", icon: "bolt", accent: "#db2777", accent2: "#f59e0b", port: 9807,
    short: "Clean CSV and Excel files step by step, see every change before it happens, and reuse the steps on next month's file.",
    problem: "Exports from other systems arrive with mixed dates, stray spaces and duplicates, and fixing them by hand is slow and risky.",
    alternatives: "Fixing exports by hand in a spreadsheet, or data-preparation tools built for analysts.",
    workflow: ["Upload CSV or Excel", "Get recommended fixes", "Preview each change, then apply", "Export clean data and a processing report"],
    signature: { name: "Safe cleaning preview", text: "Every fix first shows the exact cells it would change and the rows it would remove, before and after." },
    highlights: ["Data quality score", "Saved recipes with column check", "Plain-English steps", "Own CSV and XLSX reader, formula-safe export"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL JSONB", "CSV / XLSX parsing"],
  },
  {
    slug: "invoiceflow", name: "InvoiceFlow", category: "Invoicing", icon: "mail", accent: "#4f46e5", accent2: "#06b6d4", port: 9808,
    short: "Invoices, estimates, credit notes and recurring billing, with a payment tracker that drafts reminders for you to send.",
    problem: "Freelancers lose money to late invoices because chasing payments is awkward and easy to forget.",
    alternatives: "Invoice templates in a word processor, or full accounting software.",
    workflow: ["Send an estimate; the client accepts online", "Turn it into an invoice", "Tracker plans reminders and drafts them", "Record payments; risk is explained"],
    signature: { name: "Invoice-to-payment tracker", text: "A timeline and reminder schedule for every invoice, with drafted messages that a person reviews and sends." },
    highlights: ["Estimates → invoice in one click", "Credit notes and recurring invoices", "Client payment history and risk reasons", "PDF export"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "Own PDF writer"],
  },
  {
    slug: "bugboard", name: "BugBoard", category: "Issue tracking", icon: "bug", accent: "#dc2626", accent2: "#f97316", port: 9809,
    short: "Bug reports with marked-up screenshots, a fix-then-verify flow, releases and automatic regression flags.",
    problem: "Bug reports arrive without steps or screenshots, and fixed bugs come back without anyone noticing.",
    alternatives: "Bug reports sent by chat and email, or large issue trackers built for big engineering teams.",
    workflow: ["Report with a marked-up screenshot", "Report check asks for missing details", "Fix goes into the next release", "Verify — or a regression is flagged"],
    signature: { name: "Report check", text: "Every open bug shows what a developer still needs to reproduce it, and asks the reporter in one click." },
    highlights: ["Screenshot boxes and arrows before upload", "Severity separate from priority, labels", "Releases with found-in / fixed-in", "Public report form"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "Canvas", "Claude API (optional)"],
  },
  {
    slug: "formforge", name: "FormForge", category: "Forms", icon: "list", accent: "#7c3aed", accent2: "#2563eb", port: 9810,
    short: "Forms with show-if rules and multi-step pages, file uploads, signed webhooks and data retention — or drafted from one sentence.",
    problem: "Long forms ask everyone every question, so people give up halfway and teams copy answers into other tools by hand.",
    alternatives: "General online form builders, or questionnaires sent as documents by email.",
    workflow: ["Describe the form or start from a template", "Add rules and pages", "Share one link or embed it", "Answers flow to charts, CSV and webhooks"],
    signature: { name: "Adaptive form engine", text: "Questions and pages appear only when earlier answers call for them, and the server applies the same rules." },
    highlights: ["Signed webhooks (HMAC)", "File uploads checked by their bytes", "Retention: old answers deleted automatically", "Wording suggestions per question"],
    tech: ["Next.js 16", "TypeScript", "PostgreSQL JSONB", "Webhooks", "Claude API (optional)"],
  },
];

export const featured = products.filter((p) => p.featured);

/** Who each flagship helps (UI/UX plan, homepage section 03: "who it helps"). */
export const audience: Record<string, string> = {
  docudesk: "Small offices, legal and HR teams that keep their knowledge in files.",
  helpdesk: "Small support teams answering customers from a shared mailbox.",
  teamboard: "Small product and agency teams that need to see who is doing what.",
  outreachos: "Developers in India applying to remote jobs worldwide.",
};

/** "How I Build Software" (UI/UX plan, homepage section 06). */
export const buildSteps: { title: string; text: string; icon: import("@p10/core/ui/icons.tsx").IconName }[] = [
  { title: "Understand", text: "The problem and who has it", icon: "search" },
  { title: "Plan", text: "Screens, data and rules", icon: "list" },
  { title: "Design", text: "Clear, few-click UI", icon: "eye" },
  { title: "Build with AI", text: "AI-assisted, reviewed code", icon: "sparkles" },
  { title: "Test", text: "Unit + browser tests", icon: "check" },
  { title: "Debug", text: "Fix the cause, not the sign", icon: "bug" },
  { title: "Ship", text: "CI, builds, health checks", icon: "bolt" },
  { title: "Improve", text: "Feedback and usage", icon: "star" },
];
