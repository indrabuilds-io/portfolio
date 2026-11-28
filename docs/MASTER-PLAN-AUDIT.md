# Master Building Plan — V1 audit and build tracker

Source of truth: the owner's plan
`C:\Users\Indrajeet\Downloads\for job 10 in 1 webapps AI-NATIVE DEVELOPER PORTFOLIO\MATER BUILDING PLAN AI-NATIVE DEVELOPER PORTFOLIO.txt`
(24 parts, 11 products). This file is Part 19 "Priority 1 — Existing V1 Audit" plus the Part 21 tracker.

Labels (Part 19): **KEEP** works and matches the plan · **FIX** exists but has a gap · **ADD** missing, small ·
**UPGRADE** exists, needs more depth · **BUILD NEXT** missing, larger piece of work · **SKIP** not built (reason given).

Rules carried from the plan (Part 23) into every stage: no fake numbers, users or testimonials; no country claims without validation;
AI always shows Claude vs built-in, keeps humans approving external actions, has a free fallback, and is unit tested;
each stage ends with its app's e2e + unit tests green.

## Skipped on purpose
| Plan item | Why |
|---|---|
| Spanish/French/Hindi/Arabic… translations, RTL, multi-language forms (Parts 10.2, FormForge) | Owner rule: English only in every product. Locale-aware dates, numbers, currency and time zones are kept (Intl). |
| User interviews, willingness to pay, beta users, paid pilots (Parts 8, 12.5) | Owner tasks, not code. The apps get a feedback form so real feedback can be collected. |
| Payment provider, pricing plans that charge money (12.2–12.3) | No payment account yet; a transparent "Pricing" section can be shown as "not for sale yet". |
| LinkedIn, demo videos, resume content, mock interviews (14.4, 16) | Owner tasks. The site gets a CV page and video slots. |
| OCR on scanned images, malware scanning (DocuDesk, 11.5) | Need paid/heavy services; documented as known limits. |
| Live inbox monitoring and auto-apply (OutreachOS) | Plan requires human approval; v1 uses pasted emails and drafts only. |

---

## 01 DocuDesk — flagship
KEEP: upload with byte-checked types, bulk upload (10), PDF/text preview, flat folders, tags, Postgres full-text search with highlights,
sort/filter, download, workspace isolation, text extraction per page, Ask-all-documents with page citations + "not found" answer, activity log.
| Label | Item |
|---|---|
| ADD | Trash (soft delete + restore + empty), archive, favorites, recent documents view |
| BUILD NEXT | Version history: upload a new version, list versions, restore, change record; duplicate detection by SHA-256 |
| BUILD NEXT | AI per document: summary, key-information extraction, category classification (Claude + built-in fallback) |
| ADD | Custom metadata fields (key/value), categories |
| BUILD NEXT | Document comparison (two documents or two versions, text diff) |
| ADD | Sharing link with expiry (read-only), export list as CSV |
| FIX | More formats: DOCX text extraction (plan: "multiple file formats") |
| FIX | Ask answers: show "cannot be verified" badge when Claude's answer has no citation |

## 02 HelpDesk Lite — flagship
KEEP: shared inbox with views, search, tickets, assignment, priority, tags, status, replies + internal notes, saved replies, SLA targets,
public form + customer status page, overview report, team page, AI draft reply (human sends).
| Label | Item |
|---|---|
| ADD | Customer profiles with ticket history |
| ADD | File attachments on tickets and replies |
| BUILD NEXT | Knowledge base: articles, public help centre, article suggestions on tickets and on the public form |
| BUILD NEXT | AI: ticket summary, classification + priority recommendation, similar tickets, repeated-question detection, suggested solution from KB |
| ADD | Escalation rule (SLA breach → escalate + notify), in-app notifications |
| ADD | Customer feedback (rating after solved) and reopen rate in reports |

## 03 TeamBoard — flagship
KEEP: projects, kanban with drag and drop, quick add, task details, single assignee, priority, due dates, labels, checklist, comments,
activity, filters, My tasks, team workload.
| Label | Item |
|---|---|
| BUILD NEXT | **My Next Best Action** (signature): ranked next steps, blocked work, approaching deadlines |
| BUILD NEXT | Dependencies (blocked by) + blocked-task detection; milestones |
| ADD | List view, calendar view, timeline view |
| ADD | Mentions (@name) with notifications, attachments |
| ADD | Project templates, recurring tasks |
| BUILD NEXT | AI: project summary, task drafting from a sentence, deadline-risk warnings; project health + progress report page |

## 04 ClientSpace
KEEP: client spaces, secret portal link, files both ways with previews, approvals with versions and comments, activity log.
| Label | Item |
|---|---|
| BUILD NEXT | **Client Progress Hub**: milestones + progress on the portal |
| ADD | File requests (ask the client for a file, track status), request templates |
| ADD | Link expiry, approval reminders, client task list |
| ADD | AI activity summary for a client |

## 05 BookFlow
KEEP: services, week calendar, hours + days off, buffers, notice/horizon rules, public booking with visitor time zone, confirmation + .ics,
cancel by customer/owner, manual booking, double-booking prevention (lock + recheck), DST-safe slot maths.
| Label | Item |
|---|---|
| ADD | Rescheduling (customer link + owner) |
| BUILD NEXT | Staff members with their own availability (multiple calendars) |
| ADD | Customer profiles with booking history, search |
| ADD | No-show tracking, reminders (outbox; real email at account setup), cancellation window rule |
| ADD | Waitlist for full days, capacity per service |
| ADD | AI: availability suggestions, booking-day summary |

## 06 StockPilot
KEEP: products, SKUs, ledger-based stock, adjustments with reasons, suppliers, purchase + sales orders, goods received, low-stock status,
reorder points + rule-based reorder drafts, valuation, CSV export.
| Label | Item |
|---|---|
| BUILD NEXT | Multiple locations + transfers |
| ADD | Returns, batch + expiry tracking |
| FIX | Supplier lead time used for "order by" dates and stockout risk |
| ADD | Discrepancy investigation (stock count vs ledger) |
| ADD | AI: unusual stock-change alerts, reorder suggestions with reasons, supplier performance summary |

## 07 DataClean Studio
KEEP: CSV/XLSX import with checks, profiling, type detection, 13 cleaning steps, validation rules, suggestions, undo per step, start over,
search, problem filter, CSV/XLSX export with formula guard.
| Label | Item |
|---|---|
| BUILD NEXT | **Safe Cleaning Preview** (signature): before/after diff of a step before applying |
| ADD | Data quality score + processing report |
| ADD | Saved recipes reusable on another dataset; schema comparison |
| ADD | AI: cleaning recommendations, column interpretation, plain-English transformation → previewed step |

## 08 InvoiceFlow
KEEP: clients, invoices with numbering, statuses incl. partial/overdue, PDF export, public invoice link with viewed status, payments,
expenses with categories, overview with ageing.
| Label | Item |
|---|---|
| ADD | Estimates/quotes → convert to invoice |
| ADD | Credit notes, recurring invoices |
| BUILD NEXT | **Invoice-to-Payment Tracker** timeline + reminder schedule with drafted reminders (sent by a person) |
| ADD | Activity log, customer payment history page |
| ADD | AI: payment-risk insight, reminder drafting, expense category suggestions |
| KEEP | One currency per workspace; no tax-compliance claims (plan 08 global rule) |

## 09 BugBoard
KEEP: projects with numbering, screenshots (paste/drag), steps/expected/actual, environment, priority, assignee, fix → verify flow,
duplicates, public report form, overview, AI triage.
| Label | Item |
|---|---|
| ADD | Screenshot annotation (draw boxes/arrows before upload) |
| ADD | Severity separate from priority, labels |
| ADD | Releases (found in / fixed in) + regression flag |
| ADD | AI: bug summary + missing-reproduction-step suggestions |

## 10 FormForge
KEEP: builder with live preview, 9 field types, templates, public link, draft/live/closed, server validation, answers + CSV,
analytics, embed, save-conflict check, AI answer summaries.
| Label | Item |
|---|---|
| BUILD NEXT | **Adaptive Form Engine** (signature): conditional logic (show question if …) + multi-step pages |
| ADD | File upload field, webhooks with signed payloads, email notification setting, data retention setting |
| ADD | AI: generate a form from a description, question improvement |
| SKIP | Multi-language forms, RTL (English only) |

## 11 OutreachOS — new (port 9811)
| Label | Item |
|---|---|
| BUILD NEXT | O1: app skeleton; candidate profile (skills + evidence = the 10 live apps, GitHub); jobs added by paste/URL/CSV |
| BUILD NEXT | O2: eligibility engine (India-eligible / worldwide / restricted / unknown, with the evidence sentence) |
| BUILD NEXT | O3: **Global Job Match + Portfolio Proof** — required vs actual skills, matching projects, missing skills |
| BUILD NEXT | O4: pipeline (saved → applied → interview → offer), follow-up reminders, contacts |
| BUILD NEXT | O5: drafts (cover letter, message) needing approval; pasted reply classification; interview prep; offer comparison |
| ADD | O6: job feeds only from sources whose terms allow it (checked first); warning signals for questionable listings |

## Portfolio website (Part 3)
| Label | Item |
|---|---|
| UPGRADE | Hero to the plan's headline and description; 11-product statement |
| UPGRADE | Featured: DocuDesk, HelpDesk Lite, TeamBoard, OutreachOS; every card: category, problem solved, key workflow, signature capability, tech, demo, GitHub, case study |
| BUILD NEXT | Case study pages for DocuDesk, HelpDesk Lite, TeamBoard (16 sections from Part 3E) |
| ADD | Engineering capabilities (only what is shown in code), About, Contact form, CV page |

## Engineering foundation (Parts 6, 11, 14)
| Label | Item |
|---|---|
| ADD | GitHub Actions CI: typecheck + unit tests + build per app (runs once the repo exists) |
| ADD | README per app: install, env, architecture + database diagrams, API, tests, security notes, limits, roadmap, changelog |
| ADD | Shared: audit-log helper, notification helper, error boundary + friendly error pages, account data export + delete |
| ADD | Reduced-motion support, skip-to-content link, focus checks (WCAG 2.2 AA where practical) |

---

## Build order (tracker) — Part 19 / Part 22
Status: ☐ planned · ◐ in progress · ☑ done (tests green)

| # | Stage | Status |
|---|---|---|
| P1 | This audit | ☑ 2026-11-24 |
| D1 | DocuDesk: trash/restore, archive, favorites, recent | ☑ 2026-11-24 — 15/15 e2e |
| D2 | DocuDesk: versions + restore + duplicate detection | ☑ 2026-11-24 — 17/17 e2e |
| D3 | DocuDesk: AI summary / key info / classification + unverified badge | ☑ 2026-11-24 — 18/18 e2e + 8 unit; known limit: built-in summary can keep a PDF heading that shares a line with text |
| D4 | DocuDesk: compare, custom metadata, share links with expiry, DOCX, CSV export | ☑ 2026-11-24 — 22/22 e2e + 14 unit |
| H1 | HelpDesk: customer profiles + attachments | ☑ 2026-11-24 — 16/16 e2e |
| H2 | HelpDesk: knowledge base + public help centre + suggestions | ☑ 2026-11-24 — 20/20 e2e + 10 unit; built-in word matching (no AI key needed) |
| H3 | HelpDesk: AI summary/classify/priority/similar + escalation + feedback | ☑ 2026-11-24 — 23/23 e2e + 15 unit; built-in insights always, Claude on request when a key is set; escalation runs on page load (no cron) |
| T1 | TeamBoard: My Next Best Action + dependencies + blocked + milestones | ☑ 2026-11-24 — 18/18 e2e + 6 unit; ranking explained per task (late, due soon, priority, unblocks, in progress, milestone) |
| T2 | TeamBoard: list / calendar / timeline views | ☑ 2026-11-24 — 21/21 e2e + 12 unit; view kept in URL (?view=list&sort=…, ?view=calendar&m=YYYY-MM) |
| T3 | TeamBoard: mentions, attachments, templates, recurring | ☑ 2026-11-24 — 26/26 e2e + 20 unit |
| T4 | TeamBoard: AI summary/drafting/risk + health + reports | ☑ 2026-11-24 — 28/28 e2e + 27 unit; built-in always, Claude on request with a key |
| O1–O6 | OutreachOS MVP | ◐ O1 ☑ 2026-11-24 (skeleton, profile + skills with evidence + 10 projects, jobs by paste / CSV / source link, duplicate check) — 11/11 e2e + 8 unit; O2 ☑ eligibility engine (India / worldwide / region / restricted / not stated + evidence sentence, IST overlap, contract/EOR/visa/relocation signals, your own employer check overrides) — 13/13 e2e + 18 unit; O3 ☑ Job Match + Portfolio Proof (required vs nice-to-have, level per skill, live projects as proof, missing skills, years gap, explained score, best-match sort) — 14/14 e2e + 22 unit; O4 ☑ pipeline (saved → applied → interviewing → offer / closed, history with notes, funnel rates), follow-up reminders (suggested per move, closed with the application, due count in menu), contacts — 17/17 e2e + 25 unit; O5 ☑ drafts (cover letter + message from own facts, claims check blocks approval, edit removes approval, copy only after approval, never sent), pasted reply sorting with evidence + one-click next steps, interview prep questions + notes, offers + comparison — 21/21 e2e + 31 unit; O6 ☑ sources with your own terms check (feed files RSS/Atom only from checked sources, never fetched), listing warning signs with quoted evidence — 23/23 e2e + 38 unit. **OutreachOS MVP ☑ 2026-11-24, home card live** |
| C1 | ClientSpace upgrades | ☑ 2026-11-24 — Client Progress Hub (milestones + progress on portal), file requests + 3 templates (client uploads fulfil them), client task list, link expiry (7/30/90 days, kept on new link), approval reminder (message + mailto + "I sent it", no double nudge in 2 days), activity summary (built-in + Claude on request) — 17/17 e2e + 5 unit. Not covered by e2e: the expired-link page (needs time to pass) |
| B1 | BookFlow upgrades | ☑ 2026-11-24 — staff with own hours (anyone → least busy free person), customer reschedule link + owner move, cancellation window, customer profiles + notes + search, no-show marking, group sessions (capacity), messages outbox (confirmation/reminder/new time/cancelled/waitlist; honestly not sent until email is set up), waitlist for full days (told on cancellation), day summary + availability suggestions (built-in + Claude) — 22/22 e2e + 17 unit. Not e2e-covered: joining the waitlist from the booking page (needs a really full day; server refuses non-full days) |
| S1 | StockPilot upgrades | ☑ 2026-11-24 — locations + transfers, stock per location, customer returns (restock vs damaged), lead time → order-by date / stockout risk / suggested qty with reasons, batches + expiry (lot on PO line, first-expiring-first-out on ship, move and correction), stock counts (blind count, differences by value, movements since last count to investigate, apply as adjustments), unusual-change alerts, supplier performance (on-time %, actual vs promised days) — 22/22 e2e + 13 unit |
| DC1 | DataClean upgrades | ☑ 2026-11-24 — Safe Cleaning Preview (every fix, hand-built step and plain-English request shows changed cells before/after and rows to be removed; Apply or Cancel), data quality score (completeness/validity/uniqueness/tidiness) + processing report page and Markdown download, saved recipes reusable on another dataset with column comparison (matched, case-only matches, missing → step skipped), column meaning guesses, plain English → previewed step (built-in reader, Claude only when set and needed), empty-cell layout bug fixed — 18/18 e2e + 24 unit |
| IV1 | InvoiceFlow upgrades | ☑ 2026-11-24 — part 1: Invoice-to-Payment Tracker (timeline, reminder schedule −3/0/+7/+14/+30 with drafted reminders a person sends and records; optional Claude rewrite), payment-risk insight with reasons, Reminders queue, activity log, client payment history page. Part 2: estimates (EST- numbering, valid-until, client accepts from the link, accepted/declined/expired, one-click convert to invoice), credit notes (CN-, prefilled from what is owed, refused above the balance, reduce the balance and show on invoice/PDF/timeline), recurring invoices (monthly/3/6/12, month-end safe dates, drafts only, made when the app opens or with Create now; pause/resume/stop), expense category suggestions from own history or vendor name (never override a manual choice) — 25/25 e2e + 21 unit |
| BB1 | BugBoard upgrades | ☑ 2026-11-24 — part 1: severity separate from priority, labels (filterable), releases (found in / fixed in, release notes page, Mark released), fix goes into the next release, automatic regression flag when a verified fix that shipped is reopened, regression filter. Part 2: screenshot mark-up before upload (boxes and arrows, 3 colours, undo/clear, full resolution, also on the public form), Report check on every open bug (factual summary, N of 5 needed details, missing details with the question to ask, "Ask in a comment" / "Email the reporter"; optional Claude check that only adds summary + questions) — 22/22 e2e + 27 unit |
| FF1 | FormForge upgrades | ☑ 2026-11-24 — part 1 ☑ 2026-11-24 — Adaptive Form Engine: "Show only if" rules on questions and pages (is / is not / includes / at least / at most / answered / not answered, only earlier questions, checked on save), page breaks → multi-step public form (Step N of M that updates as answers change, Next checks required questions on the step, Back, Enter moves on), live show/hide as people type, the server applies the same rules (hidden questions never required, their answers never saved), page breaks left out of answers/analytics/CSV, builder preview shows pages and rule tags, new "Product day sign-up" template + demo form — 18/18 e2e + 20 unit. part 2a ☑ — file upload question (type checked by its bytes, 4 MB, team-only download, kept only when the question was shown), signed webhooks (HMAC-SHA256 of "timestamp.body", private networks refused, no redirects, 5 s timeout, sent after the person sees "Sent!", delivery log + Send a test + new secret), email notifications (queued in an outbox until an email service is connected; no fake sending), data retention (keep forever / 30 / 90 / 180 / 365 days; old answers and files deleted automatically) — 20/20 e2e + 27 unit. part 2b ☑ — "Describe your form" drafts a whole form (built-in rules for lists, options in brackets, yes/no, dates, numbers, files, sizes; starting sets for feedback/job/event/booking; Claude when a key is set, checked by the same design rules), "Suggest better wording" per question (shouting, filler, leading questions, two questions in one, missing question mark; never cuts an indirect question into a fragment; Ask Claude when a key is set) — 22/22 e2e + 34 unit |
| W1 | Portfolio website to Part 3 | ☑ 2026-11-24 — hero with the plan headline + description, core stack, 11-product statement and numbers counted from the code (scripts/portfolio-facts.mjs → apps/home/lib/facts.json: tables, screens, routes, test counts); featured DocuDesk / HelpDesk Lite / TeamBoard / OutreachOS with category, problem, workflow, signature capability, tech, demo, code link (at launch), case study; all 11 products each with its own signature + highlights + facts; 4 case studies with the 16 Part 3E sections (database, API and testing sections read from the code; every bug/fix verified against the code); engineering capabilities with evidence only (Tailwind, CI/CD, deployment deliberately not listed yet); About (6 topics); Contact with mailto form; printable CV page; all 11 screenshots refreshed — 9/9 site e2e + 3 unit. Owner fills email/GitHub/LinkedIn/repo/experience/education in apps/home/lib/profile.ts at launch |
| E1 | CI, READMEs, shared engineering items | ☑ 2026-11-25 — part 1 ☑ 2026-11-24 — GitHub Actions CI (.github/workflows/ci.yml: typecheck + all unit tests, then build per app; first runs once the repo exists — browser suites stay local because they need running apps), shared audit log (core_audit: sign-up, sign-in, failed sign-in, sign-out, data export, account deleted; no personal data in details), account page in all 11 apps (/app/account: details, Download my data as JSON with secrets hidden, recent activity, Delete my account with typed DELETE; sole-member workspaces deleted with their files; demo accounts protected), friendly 404 + error + global error pages in all 12 sites, skip-to-content link on every page (all <main> targets), FormForge file clean-up hook — scripts/e2e-shared.mjs 11/11 apps + 238 unit tests + HelpDesk and website suites re-run green. Notification helper not added: each app that needs notifications already has its own (HelpDesk, TeamBoard, InvoiceFlow, BookFlow outbox, FormForge outbox). Part 2 ☑ 2026-11-25: README per app + root README, generated by scripts/readmes.mjs from facts.json (tables with a mermaid diagram, screens, API routes, test counts) + apps/home/lib products, case studies and readme-notes.ts (install, env, architecture, security, known limits, roadmap, changelog); apps/home/tests/readme.test.ts fails when a README is stale — 7/7 home unit tests. |
| — | Account setup → go live → ONE full test → apply (Part 19 P6) | ☐ |
