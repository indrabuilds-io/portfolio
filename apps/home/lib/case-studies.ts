/**
 * Engineering case studies for the flagship products: the plan's 16 sections (Part 3E)
 * plus Trade-offs, Evidence of results and User feedback (Part 14.3) — 19 in all.
 * Written from the code and the build log (docs/MASTER-PLAN-AUDIT.md). Database, API, Testing and Evidence also show
 * tables, routes and test counts read from the code (lib/facts.json), so they cannot drift from reality.
 */

export type CaseStudy = {
  slug: string;
  intro: string;
  problem: string;
  users: string[];
  pains: string[];
  limits: string[];
  solution: string;
  journey: string[];
  architecture: string[];
  database: string;
  api: string;
  decisions: { title: string; why: string }[];
  /** What each big choice costs (plan Part 14.3 "Trade-offs"). */
  tradeoffs: { choice: string; cost: string }[];
  ai: string[];
  security: string[];
  testing: string;
  challenges: { problem: string; fix: string }[];
  outcome: string;
  /** Checkable results only (plan Part 14.3 "Evidence of results"); test counts are added from the code. */
  evidence: string[];
  /** Real quotes from real testers, added after launch, unedited (plan Part 14.3 "User feedback"). Empty = says so honestly. */
  feedback: { quote: string; who: string; changed?: string }[];
  future: string[];
};

/** Shared by every product: one small core package used by all 11 apps. */
export const SHARED_ARCHITECTURE = [
  "Monorepo with one shared core package (sign-in, database, migrations, file storage, AI helper, rate limits, UI shell) and one Next.js app per product.",
  "Next.js 16 App Router with React 19 Server Components; changes go through server actions, and every action checks the session again on the server.",
  "PostgreSQL through postgres.js; schema changes are ordered migrations stored in the code. Development uses an embedded PostgreSQL (PGlite).",
  "Files go to storage behind one interface: the local disk while developing, a private cloud bucket in production.",
  "Optional Claude features go through one helper with spending limits per workspace and per server; if there is no key or a call fails, a free built-in method answers instead.",
];

export const STAGES = [
  "Problem", "Target users", "User pain points", "Existing workflow limitations", "Product solution", "User journey",
  "Technical architecture", "Database design", "API implementation", "Important technical decisions", "Trade-offs",
  "AI capabilities", "Security and permissions", "Testing", "Challenges and debugging", "Final outcome", "Evidence of results",
  "User feedback", "Future improvements",
] as const;

export const caseStudies: CaseStudy[] = [
  {
    slug: "docudesk",
    intro: "A document hub for small teams: upload files, find any sentence inside them, and get answers that point to the exact page.",
    problem: "Important knowledge sits inside PDFs and Word files — contracts, policies, reports. Shared drives can only search file names, so finding one clause means opening documents one by one and reading.",
    users: ["Small offices and agencies with many contracts and policies", "Operations and HR people who answer questions from documents", "Anyone who needs to show where an answer came from"],
    pains: ["Search only matches file names, not what is inside", "No way to tell which version of a file is current", "Answers from memory cannot be checked", "Sharing a file by email loses control of who has it"],
    limits: ["Folders and naming rules break down as files grow", "Comparing two versions means reading both side by side", "Sharing links never expire", "AI chat tools answer confidently without showing their source"],
    solution: "DocuDesk reads the text of every PDF, Word and text file on upload, stores it page by page in a PostgreSQL full-text index, and answers questions by quoting the best-matching passages with their page numbers. Versions, line-by-line comparison, expiring share links, trash and restore make it safe to use day to day.",
    journey: ["Upload a PDF, Word or text file (type checked from its bytes)", "The text is read and split into page passages", "Search with normal words, or ask a question", "Open the source at the page that answers it", "Upload a new version, compare the changes, restore if needed", "Share a read-only link that expires"],
    architecture: [
      "Upload: the file type is decided from its first bytes; PDFs are read with unpdf, Word files with a small built-in .docx reader (a .docx is a ZIP with XML inside), text files directly.",
      "Indexing: each page becomes passages in a table with a generated tsvector column; documents also get a weighted vector (title A, text B).",
      "Questions: meaningful words become an OR query, passages are ranked with ts_rank_cd, and the best sentence of the top passage is quoted.",
      "Insights (summary, key facts, document type) are built-in and extractive by default, so they never invent text; Claude can write them when a key is set.",
    ],
    database: "Documents, page passages (with a generated full-text vector), versions, folders, share links, favourites and views, activity and saved insights. Every row carries its workspace id and every query filters on it.",
    api: "Most work runs through server actions. Two file routes stream stored files with safe headers: one for the signed-in team, one for expiring share links.",
    decisions: [
      { title: "PostgreSQL full-text search instead of a vector database", why: "Ranked search with stemming is built in, needs no extra service, and stays cheap to run. Answers quote real passages, so they can always be checked." },
      { title: "Passages are stored per page", why: "Every answer can say which page it came from, so a person can verify it in seconds." },
      { title: "No AI key needed", why: "Without a key the app quotes the best passage; with a key Claude writes a short answer that must cite the passages — if it cites none, the answer is marked “unverified”." },
      { title: "Own .docx reader and PDF writer", why: "Fewer dependencies to maintain; both are small and tested." },
    ],
    tradeoffs: [
      { choice: "Keyword full-text search, not semantic search", cost: "A question worded differently from the document (“holiday” vs “annual leave”) can miss. Stemming helps; synonyms do not." },
      { choice: "Read the text layer only, no OCR", cost: "Scanned PDFs upload but have no text to search. OCR needs a paid service, so it waits." },
      { choice: "Quote passages instead of writing answers by default", cost: "Answers read less smoothly than a chat reply, but every word can be checked on its page." },
    ],
    ai: ["Question answering grounded in the team's own documents, with page citations", "Summary, key facts and document type — marked unverified until a person checks them", "Spending limits per workspace and per server, with a free fallback when the limit is reached"],
    security: ["Every query is scoped to the signed-in workspace; ids from the browser are never trusted alone", "File types are detected from bytes; scripts (SVG, HTML) are refused", "Files are served as downloads with nosniff and a sandboxing policy", "Share links are random tokens with an expiry date and can be revoked", "Passwords hashed with scrypt; session tokens stored only as SHA-256 hashes"],
    testing: "Browser tests click through the real flows (upload, search, ask, versions, compare, share, trash) against a fresh demo workspace; unit tests cover the text comparison, the .docx reader, question terms and the built-in insights.",
    challenges: [
      { problem: "Answers quoted a PDF heading glued to the sentence below it.", fix: "Line breaks now count as sentence boundaries when picking the best sentence. A remaining limit is documented: the built-in summary can keep a heading that shares a line with text." },
      { problem: "A Claude answer could sound right without pointing at any passage.", fix: "Answers that cite none of the retrieved passages are labelled “unverified”, so nobody mistakes them for a sourced answer." },
      { problem: "Comparing two very large versions could hang the server.", fix: "The line-by-line comparison caps its input size and says when a document is too long to compare in full." },
      { problem: "While adding AI usage tracking, “Ask your docs” turned out to call Claude with its own client, skipping the shared spending limit.", fix: "All Claude calls now go through one core helper that applies the limits, an operator off-switch and a usage record (tokens and estimated cost, never the text)." },
    ],
    outcome: "A working document hub with search inside files, sourced answers, versions with compare and restore, and expiring share links — usable without any AI key, and with Claude as an optional upgrade.",
    evidence: [
      "Production build: about 178 KB of gzipped JavaScript on first load, inside a 250 KB budget checked by scripts/perf-budget.mjs.",
      "Security suite: 14 browser checks pass on DocuDesk (sign-in limits, roles, two-step sign-in, security headers).",
      "AI evaluation tests replay recorded Claude outputs: invented facts are flagged, wrong page numbers fixed, and an answer citing no passage is marked unverified.",
    ],
    feedback: [],
    future: ["OCR for scanned PDFs (needs a paid service)", "Malware scanning of uploads", "Semantic search alongside keyword search", "Folder access per person (today: per role — owners and admins only, or everyone)"],
  },
  {
    slug: "helpdesk",
    intro: "A support desk for small teams: one inbox for customer questions, a public help centre, and help to answer well and on time.",
    problem: "Small companies answer customers from a shared mailbox. Questions get missed, the same answer is written again and again, and nobody can see which customers have waited too long.",
    users: ["Support agents in small companies", "Founders who answer support themselves", "Customers who want an answer without writing in"],
    pains: ["Tickets slip through when several people share one mailbox", "No history of what a customer asked before", "The same questions arrive every week", "No early warning when a reply is overdue"],
    limits: ["Email folders cannot track status or owner", "Help articles live in a separate tool and are not suggested at the right moment", "Quality is invisible: nobody asks customers how it went"],
    solution: "HelpDesk Lite turns each question into a ticket with a status, owner and priority. Each ticket shows the customer's history, similar solved tickets and matching help articles, plus a reply draft the agent reviews. Tickets that pass their first-reply target are escalated, and customers rate the answer.",
    journey: ["Customer searches the public help centre, then writes in", "The ticket arrives with suggested articles and similar tickets", "An agent takes it and edits a drafted reply", "If the first reply is late, the ticket is escalated and the team is notified", "The customer rates the answer; ratings feed the quality overview"],
    architecture: [
      "Tickets, messages and internal notes in PostgreSQL; attachments checked by their bytes and stored privately.",
      "Built-in insight rules (pure, unit tested) give a summary, category, priority advice, similar tickets and repeated questions; Claude can replace them when a key is set.",
      "Knowledge-base matching scores articles against the customer's words and shows the best ones on the ticket and in the public form.",
      "Escalation runs when the team opens the app: tickets past their first-reply target (urgent 1 h, high 4 h, normal 24 h, low 48 h) are escalated once.",
    ],
    database: "Tickets, messages (customer, agent or internal note), customers, attachments, saved replies, help articles, notifications and ratings — all scoped to the workspace.",
    api: "Server actions handle ticket work; one route serves attachments only to the signed-in team. The public help centre and contact form read only published articles.",
    decisions: [
      { title: "Drafts, never automatic replies", why: "A person always reviews and sends; the draft uses the team's saved replies for tone, and internal notes are marked team-only." },
      { title: "Built-in rules first, Claude optional", why: "The desk is fully useful with no AI key and no running cost; Claude improves the same features when switched on." },
      { title: "Escalate once, safely", why: "An update that only matches tickets not yet escalated makes the rule safe even if two requests run at the same time." },
    ],
    tradeoffs: [
      { choice: "Escalation runs when the team opens the app, not on a background timer", cost: "A ticket nobody looks at overnight escalates when the first person signs in — but there is no extra scheduler to run or pay for." },
      { choice: "Built-in rules before AI", cost: "Summaries and categories are plainer than a model's, but they cost nothing and never invent facts." },
      { choice: "No email in or out yet", cost: "Customers write through the form or help centre; email needs a mail service, which comes with launch." },
    ],
    ai: ["Ticket summary, category and priority advice", "Similar solved tickets and repeated questions across the inbox", "Reply drafts that the agent edits and sends", "Matching help articles for customers before they write in"],
    security: ["Workspace scoping on every query", "Internal notes never shown to customers", "Attachments checked by bytes, served as downloads with safe headers", "Rate limits on the public contact form", "Tickets and internal notes are visible only to the signed-in team"],
    testing: "Browser tests cover the help centre, writing in with attachments, agent replies, escalation, notifications and ratings; unit tests cover article matching, insight rules and reply drafting.",
    challenges: [
      { problem: "Help-article matching treated everyday words like “after” as meaningful, so unrelated articles matched.", fix: "Everyday words (after, page, says, today …) went on a stop list and words are stemmed before matching." },
      { problem: "“Similar tickets” matched on words such as “page” and “says” that appear everywhere.", fix: "Similar tickets now need a match score of at least 6 and at least two shared meaningful words; a unit test uses exactly such a ticket." },
      { problem: "Two requests at once could escalate the same ticket twice.", fix: "The escalation update only succeeds while escalated_at is still empty, so it happens exactly once." },
    ],
    outcome: "A complete support desk: shared inbox with owners and statuses, customer history, a public help centre, reviewed reply drafts, escalation and satisfaction ratings.",
    evidence: [
      "AI evaluation test on a recorded ticket: the reply picker prefers “we will check” over a saved reply claiming a refund is already done, and returns nothing rather than a weak match.",
      "Escalation is safe under parallel requests: the update only matches tickets not yet escalated, so each escalates once.",
    ],
    feedback: [],
    future: ["Receive tickets by email (needs a connected mailbox)", "Send replies by email once an email service is set up", "Business-hours aware reply targets", "Article usefulness votes"],
  },
  {
    slug: "teamboard",
    intro: "Project management for small teams that shows each person what to do next — and why.",
    problem: "On busy projects people lose track of what matters today. Blocked work hides in the board, and deadlines slip quietly until it is too late to react.",
    users: ["Small product and agency teams", "Team leads who plan milestones", "Individual contributors juggling several projects"],
    pains: ["A board shows everything, not what to do first", "Dependencies live in people's heads", "Late work is noticed only at the deadline", "Status reports take time to write"],
    limits: ["Boards do not rank work for each person", "Simple tools have no dependencies or milestones", "Heavy tools need a project manager to keep them up to date"],
    solution: "TeamBoard keeps the familiar board but adds list, calendar and timeline views, dependencies with cycle checks, milestones, and a personal “My Next Best Action” list that ranks each person's open tasks with the reasons written out. A report shows project health and deadline risk.",
    journey: ["Create a project from a template or blank", "Add tasks with dates, priorities, dependencies and milestones", "Each person opens My Next Best Action", "Work moves across the board; blocked tasks are flagged", "The health report shows risks; repeating tasks come back on schedule"],
    architecture: [
      "Board, columns, tasks, checklists, comments and attachments in PostgreSQL; positions keep the drag-and-drop order.",
      "Ranking, blocked detection, dependency cycle checks and milestone health are pure functions with unit tests.",
      "Calendar and timeline maths uses YYYY-MM-DD dates in UTC so the server and the browser always agree.",
      "Reports compute health and deadline risk from the tasks; Claude can write the summary or draft tasks from a sentence when a key is set.",
    ],
    database: "Projects, columns, tasks with positions, checklists, comments, dependencies, milestones, attachments, notifications, templates and repeat rules — all scoped to the workspace.",
    api: "Server actions handle board changes; one route serves attachments only to the team.",
    decisions: [
      { title: "Explain every ranking", why: "The list shows why a task is first (for example “2 days late · Unblocks 3 tasks”), so people trust it and can disagree." },
      { title: "Refuse dependency cycles", why: "A task can never end up waiting on itself; the check runs before saving." },
      { title: "UTC dates everywhere", why: "Calendar and timeline views show the same day for everyone, whatever their time zone." },
    ],
    tradeoffs: [
      { choice: "Readable scoring rules, not a learned model", cost: "The ranking cannot learn a team's habits, but anyone can read why a task is first and disagree." },
      { choice: "Due dates without times", cost: "No hour-level deadlines; in exchange a date never shifts between time zones." },
      { choice: "A repeating task comes back when it is finished, not on a fixed calendar", cost: "An unfinished repeating task does not pile up copies, but it also does not reappear on its own." },
    ],
    ai: ["My Next Best Action ranking with reasons (built-in, free)", "Project summary and deadline risk", "Task drafting from one sentence", "Claude writes summaries and drafts when a key is set"],
    security: ["Workspace scoping on every query", "Mentions only notify members of the workspace", "Attachments checked by bytes and served safely", "Inside database transactions only the transaction connection is used"],
    testing: "Browser tests cover the board, views, dependencies, milestones, mentions, templates, repeating tasks and reports; unit tests cover ranking, cycle checks, date maths and report rules.",
    challenges: [
      { problem: "The report's “finished in the last 7 days” counted tasks completed long ago.", fix: "The count now only includes tasks whose completion date falls inside the last 7 days." },
      { problem: "Calendar days shifted for people in other time zones.", fix: "All task dates became plain YYYY-MM-DD values handled in UTC." },
      { problem: "Dependencies could form a loop, leaving tasks blocked forever.", fix: "A cycle check rejects the dependency that would close the loop." },
    ],
    outcome: "A project tool that keeps the board people know, adds planning depth (dependencies, milestones, four views) and gives every person a ranked, explained list of what to do next.",
    evidence: [
      "Ranking, dependency-cycle checks, date maths and report rules are pure functions with unit tests, including the “finished in the last 7 days” bug that the tests caught.",
      "Board, list, calendar and timeline views are clicked through in the browser suite on a fresh demo workspace.",
    ],
    feedback: [],
    future: ["Calendar sync (ICS feed)", "Time tracking per task", "More automation triggers (due date passed, task created)", "Capacity per person (hours), not only task counts"],
  },
  {
    slug: "outreachos",
    intro: "A job-search workspace for a remote developer in India: which jobs you may really apply to, how well you match, and an application pipeline you stay in control of.",
    problem: "Remote job posts rarely say clearly who may apply. Many are limited to certain countries or time zones in a sentence near the bottom, and tailoring every application by hand takes hours.",
    users: ["Developers in India looking for remote roles abroad", "Anyone running a disciplined, evidence-based job search"],
    pains: ["Applying to roles that quietly exclude your country", "Guessing how well a role fits", "Losing track of follow-ups and contacts", "Generic cover letters that overstate experience"],
    limits: ["Job boards filter by keywords, not by who may legally apply", "Spreadsheets do not remind you or link evidence", "AI writing tools invent experience if you let them"],
    solution: "OutreachOS reads a pasted job post, decides eligibility for India and quotes the sentence it is based on, matches the job's skills against your profile with your live projects as proof, and runs a pipeline with reminders. Drafts are checked against your own facts and must be approved before you copy them; nothing is ever sent or applied automatically.",
    journey: ["Paste a job post, import a CSV, or add a link from a source you have checked", "See eligibility (India / worldwide / region / restricted / not stated) with the evidence sentence", "Read the match: required and nice-to-have skills, your level, the projects that prove them", "Save it to the pipeline; follow-up reminders are suggested per stage", "Draft a cover letter, pass the claims check, approve, then copy it yourself"],
    architecture: [
      "Job parsing, eligibility, matching, pipeline timing, drafting, claims checking, reply sorting and listing warning signs are all pure functions with unit tests.",
      "Nothing is fetched from the web: people paste posts or upload feed files, and only from sources they have checked against the site's own terms.",
      "Profile, skills with evidence, projects, jobs, applications, reminders, contacts, drafts, replies, offers and sources live in PostgreSQL, scoped to the workspace.",
    ],
    database: "Profile, skills with evidence, projects, jobs, applications with stage history, reminders, contacts, drafts, replies, interview notes, offers and sources.",
    api: "Everything runs through server actions; the app has no public API, because it never acts on anyone's behalf.",
    decisions: [
      { title: "Evidence over guesses", why: "Every eligibility answer quotes the sentence behind it; when a post is unclear the answer is “not stated”, never a guess." },
      { title: "Human approval for anything external", why: "Drafts must pass a claims check and be approved; editing removes the approval; the app never sends messages or applies." },
      { title: "Respect sources", why: "No scraping: sources are recorded with the person's own terms check and only feed files they provide are read." },
    ],
    tradeoffs: [
      { choice: "No scraping or automatic fetching", cost: "Jobs are pasted or imported by hand, which is slower, but it respects every site's terms." },
      { choice: "Rule-based eligibility, not AI", cost: "Unusual wording falls back to “not stated”, so the person decides instead of the tool guessing." },
      { choice: "Never sends or applies", cost: "Every application step stays manual. That is the point: nothing goes out in someone's name unseen." },
    ],
    ai: ["Eligibility reading with evidence sentences (built-in rules)", "Explained job-match score", "Cover-letter and message drafts from your own facts, with a claims check", "Reply sorting with suggested next steps", "Interview prep questions"],
    security: ["Workspace scoping on every query", "No outbound sending or automated applying", "Listing warning signs quote the text that triggered them, as signals rather than verdicts"],
    testing: "Browser tests cover pasting and importing jobs, eligibility, matching, the pipeline and reminders, drafts with approval, replies, offers and sources; unit tests cover every rule module.",
    challenges: [
      { problem: "“2–4 years” of experience was read as 4 years.", fix: "Ranges now keep their lower bound for the years-gap check." },
      { problem: "“js” inside “Next.js” was read as a separate JavaScript requirement.", fix: "“js” now counts as JavaScript only when it stands on its own, not right after a dot as in “Next.js”." },
      { problem: "A company called “Global Remote Solutions” made posts look worldwide.", fix: "Eligibility reads location sentences, not company names." },
    ],
    outcome: "A complete job-search workspace that answers “can I apply?” with evidence, shows how strong each match is and why, and keeps every outbound step in the person's hands.",
    evidence: [
      "AI evaluation tests on recorded drafts: an honest cover letter passes; skills, projects and results that the profile cannot prove are flagged.",
      "Eligibility rules are unit tested on real-world wording, including the “Global Remote Solutions” company-name trap.",
    ],
    feedback: [],
    future: ["More feed formats from checked sources", "Calendar export for interview dates", "Salary normalisation across currencies"],
  },
];
