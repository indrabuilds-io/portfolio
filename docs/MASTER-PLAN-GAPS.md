# Master Building Plan — what is still missing (audit 2, 2026-11-25)

Audit 2 read the plan file itself, section by section (all 2,663 lines), and checked each item against the code.
About 670 plan items were checked: ~535 built, ~75 partial, ~60 missing. Skipped items are the same as in
MASTER-PLAN-AUDIT.md ("Skipped on purpose"). Everything below can be built **without any account**, unless marked (account).

Status: ☐ planned · ☑ done (tests green)

## G1 — Security and core (all apps) ☑ 2026-11-25
Built in packages/core (core-003 migration, auth.ts, roles.ts, totp.ts, log.ts, monitor.ts, health.ts, ui/team.tsx + team-view.tsx) and copied to all 11 apps
(account-actions.ts, account page Team + Two-step sections, /forgot, /reset/[token], /invite/[token], instrumentation.ts, /api/health, page CSP + HSTS in next.config, every app action uses requireEditor).
Tests: scripts/e2e-security.mjs 14/14 on DocuDesk + DocuDesk e2e green + shared checks green + 7 core unit tests (RFC 6238 vectors, role rules, log redaction).
Not done on purpose: loading.tsx skeletons — they remount client components after every save and wiped result messages (DocuDesk upload tests went red); pending buttons stay the loading state.
Original list:
- Sign-in is not rate limited (failed sign-ins are logged, not slowed down) — add a limit per email + IP
- Team: invite members, roles (owner / admin / member / viewer), role checks; today every account is a lone owner
- Forgot password: reset token flow (email sending at account setup) (email = account)
- Optional two-step sign-in (TOTP authenticator app)
- Content-Security-Policy on pages + HSTS
- /api/health per app, shared structured logger, `instrumentation.ts` onRequestError hook (hosted monitoring = account)
- `loading.tsx` skeletons on the main screens

## G2 — Shared product experience (all apps) ☑ 2026-11-26
Built in parts, shared code in packages/core, a small hook-up per app:
- G2a ☑ 2026-11-26 — Ctrl+K command centre (core/ui/command.tsx: records via each app's lib/search.ts plain-SQL sources with $1 workspace / $2 pattern,
  screens, create commands from brand.ts `create`, recent items in localStorage, `?` shortcuts list, `/`, `N`, phone header button, portal so the
  hidden sidebar cannot hide it, Tab trap, focus return) · core-004 `core_events` (anonymous: app, name, path shape, time) + `core_flags`
  (core/usage.ts track/flagOn, usage-rules.ts; flags `ai` = Claude kill switch wired into claudeJson, `command_centre`) · scripts/usage.mjs,
  scripts/flags.mjs · core migrations moved to core-migrations.ts. Tests: packages/core/tests/app-search.test.ts runs all 11 apps' search SQL
  on their real schema (14) · scripts/e2e-command.mjs 15/15 on DocuDesk + BugBoard (incl. flag off/on) · DocuDesk 22/22 + BugBoard 22/22 e2e
  after the shell change · all 283 unit tests, typecheck, lint clean. Other 9 apps: run e2e-command at the final full test (CI runs it per app).
- G2b ☑ 2026-11-26 — /app/help in all 11 apps (core/ui/help.tsx HelpView: quick start + app troubleshooting from brand.ts `help`, What's new
  from the changelog, shortcuts (ui/shortcuts.ts), shared troubleshooting, known limits, contact) · feedback form (core/ui/feedback-form.tsx,
  onSubmit + startTransition so an error keeps what was typed — React 19 reset bug caught by the test) · core-005 core_feedback (demo =
  anonymous; real account = user-tied, cascade delete, in the data export) · core/feedback.ts (5/hour) · product notes moved to
  packages/core/src/product-notes.ts (home re-exports) · sidebar + Ctrl+K "Help and feedback" · scripts/feedback.mjs ·
  scripts/e2e-help.mjs 5/5 on DocuDesk + BugBoard, e2e-command still 8/8; light + dark screenshots checked (search label + link icon wrap fixed).
- 
- G2c ☑ 2026-11-26 — core-006 core_ai_usage (feature, outcome, model, tokens, cost from res.model via core/ai-cost.ts list prices; no text) +
  core_ai_ratings (unique per person/feature/ref, cascade, in the data export) · ai.ts: one callClaude (flag, spend guard, usage record) behind
  claudeJson + new claudeText; all 14 calls named · BUG FOUND: DocuDesk Ask had its own Anthropic client (no spend limit, no flag) → claudeText
  (added to its case study) · core/ai-feedback.ts (rateAi, myRatings, aiUsageSummary) · ui/ai-rating.tsx thumbs under 15 outputs in 10 apps
  (StockPilot, OutreachOS have no AI output) · ui/ai-usage.tsx card on every Account page for owner/admin · scripts/e2e-ai.mjs green on all
  10 apps + DocuDesk 22/22 · 4 ai-cost unit tests · account cards no longer stretch (align-items: start).
- G2d ☑ 2026-11-26 — getting-started checklist on all 11 home screens (none had a real one): 3 steps per app in lib/onboarding.ts,
  either a "did it" check (core/onboarding-types.ts createdAfterStart: newer than the workspace, not future-dated, not written by the
  demo's seed transaction (xmin) — BookFlow's future-dated sample bookings broke the first, date-only rule) or a "visit" step marked from
  the page-view event · core-007 core_onboarding (visits, __skipped, __done; cascade) · core/onboarding.ts + ui/onboarding.tsx (card,
  progress bar, Skip for now; Help → "Show the getting-started checklist again") · checks run on every app's real schema in
  app-search.test.ts · scripts/e2e-onboarding.mjs green on all 11 (fresh demo 0 of 3, visit + did-it tick, skip/restore, phone) ·
  StockPilot 22/22 + DataClean 18/18 full suites still green; selector-collision scan of all app tests clean.
- G2e ☑ 2026-11-26 — core-008 core_notifications (dedupe while unread, in-app hrefs only) + core_prefs · core/notify.ts (notify to
  "all"/ids except the actor, takes the caller's tx; mutedUsers; list/read; get/savePrefs) + prefs-rules.ts (tz validated with Intl, muted
  kinds and start page only from the app's own lists, formatWhen names the zone) · ui/notifications.tsx, ui/prefs.tsx (onSubmit +
  startTransition; zone list filled in the browser to avoid hydration mismatch; start page hidden when the app has one screen),
  sidebar/phone bell with unread count, account activity in the person's zone · 9 apps on the shared module with real triggers:
  DocuDesk upload + share link opened, ClientSpace client decision, BookFlow online booking + cancel, StockPilot reorder point after an
  adjustment, DataClean upload, InvoiceFlow invoice opened + estimate accepted, BugBoard assigned (inside the tx) + public report,
  FormForge new answers (one per form while unread), OutreachOS follow-up due · HelpDesk + TeamBoard keep their own and obey muting ·
  /app/start after sign-in → chosen start page · notifications + prefs in the data export · scripts/e2e-notify.mjs green on all 11
  (real triggers + muting on 5 apps reachable from outside) · InvoiceFlow 25/25 + ClientSpace 17/17 full suites · 4 prefs unit tests.
  Not browser-tested yet: BookFlow, StockPilot, DataClean, FormForge triggers (typechecked; run them in the final full test).
- G2f ☑ 2026-11-26 — core-009 core_saved_views + core/views.ts (max 12 per list, name ≤ 40, query cleaned: plain key=value only,
  one-off flags dropped, sorted) + ui/saved-views.tsx (chips, current one marked, × remove, "Save this view" reads the address bar at
  click time — no useSearchParams) · ui/bulk.tsx BulkBar/BulkCheck (checkboxes join the form via the HTML form attribute, select all,
  "N selected", danger ops need a second click, sticky bar) · views-rules.ts bulkIds (unique, shape-checked, max 100) + bulkMessage ·
  5 filtered main lists: DocuDesk (trash ⚠ / archive / unarchive / restore), HelpDesk (assign to me / solved / close), BugBoard (assign
  to me / priority high / low, keeps the assignee), StockPilot products (archive ⚠), OutreachOS jobs (saved / applied / rejected);
  every bulk op calls the app's own single-item function (same checks, events, notifications). Left out on purpose: InvoiceFlow and
  BookFlow lists (one "show" tab is their only filter; bulk changes to money and bookings stay one at a time), DataClean, FormForge,
  ClientSpace, TeamBoard home lists (short, unfiltered). Tests: scripts/e2e-lists.mjs green on all 5 · 5 unit tests · full suites
  after the row change: HelpDesk 23/23, BugBoard 22/22, OutreachOS 23/23 · 298 unit tests, lint + typecheck clean; facts + READMEs refreshed.
Original list:
- Ctrl+K command centre: search records, jump to screens, create actions, recent items; keyboard shortcuts list
- In-app Help page (quick start, troubleshooting, contact), "What's new" (from the changelog), feedback form
- Thumbs up/down on AI output; AI cost/usage shown to the owner
- Onboarding checklist in every app (today only DocuDesk, TeamBoard, ClientSpace) with skip
- Shared notification module (8 apps have none) + user preferences (time zone, notifications, defaults)
- Saved filters, bulk actions on the main lists
- Usage events table (self-hosted, no personal data), simple feature flags

## G3 — Engineering proof (repo) ☑ 2026-11-25
ESLint (eslint.config.mjs: TypeScript + React hooks + Next rules; 43 findings fixed, incl. random form keys → core useResetKey, random colour
moved to the server; set-state-in-effect off with reason in CONVENTIONS) · CI: lint + typecheck + npm audit + unit tests, then per app a
production build started on PGlite + its browser suite + perf budget (scripts/perf-budget.mjs: 178 KB gzipped JS on DocuDesk, budget 250) +
security suite on DocuDesk — this path was run locally on the DocuDesk production build: security 14/14 + DocuDesk e2e green ·
READMEs: screenshot, system diagram, deploy section, server-action table with who may call each action (parser follows local helpers;
it confirmed every non-public action checks the session), SECURITY link, apps/home README, duplicate line removed, package versions =
changelog (test) · SECURITY.md, docs/CONVENTIONS.md, docs/OPERATIONS.md (deploy, monitor, backup, incidents, rollback),
docs/decisions/0001–0009, docs/COUNTRY-SUPPORT.md · scripts/backup.mjs + packages/core/src/backup.ts with a restore test
(types, FKs, self-references, generated columns, serials; refuses a second restore); backed up the live DocuDesk dev DB (18 tables, 1,471 rows) ·
AI evaluation tests with recorded outputs in DocuDesk, BugBoard, OutreachOS, FormForge, HelpDesk (guards extracted: checkAiFacts,
citesSources, acceptDuplicates). CI itself runs once the GitHub repo exists.
Original list:
- ESLint + lint step in CI, `npm audit` in CI, browser suites in CI (PGlite), performance budget check
- READMEs: screenshots, system architecture diagram, deployment guide, server-action reference; README for apps/home; remove repeated security line
- Decision records (docs/decisions), SECURITY.md + conventions doc, backup/restore script + restore test, incident and rollback notes
- Country support doc (what is and is not validated), version numbers in package.json match the changelog
- AI evaluation tests: recorded Claude outputs checked against the rules (citations, claims check)

## G4 — Portfolio website ☑ 2026-11-26
Built in apps/home: lib/video.ts (videoFrom: YouTube/Loom/Vimeo embed or .mp4/.webm, https only, id-checked; CSP frame-src for those hosts; 5 unit tests) +
components/extras.tsx (DemoPlayer, FeedbackLink) · `demoVideos`, `feedbackUrl`, `site` in profile.ts (env P10_VIDEO_*, P10_FEEDBACK_URL, P10_URL_HOME; empty = hidden) ·
case studies 16 → 19 sections: Trade-offs (choice + cost), Evidence of results (test counts from the code + checkable facts; "Usage numbers: none yet"),
User feedback (honest "no outside users yet" + feedback button); sections keyed by name · `alternatives` per product (featured "What people use today",
cards "Instead of:", case-study limitations) · CV: Flagship projects (tables/tests/stack) + Other projects + Portfolio link + Verified impact (hidden while empty) ·
Continuous integration capability (honest: runs on GitHub once public) · home "Tried a demo?" feedback section · READMEs gain "## Trade-offs".
Also fixed 2 older typecheck errors in home (facts-parse level() type, readme.test JSON cast). Tests: home e2e 9/9 (P10_SKIP_DEMOS=1), 14 unit, tsc + eslint clean;
video player checked by hand with a test link (embed + CSP + nothing shown on other studies).
Original list:
- Demo video slot per product and case study (owner records the videos later)
- Case studies: Trade-offs, User feedback, Evidence of results sections (honest "not yet" until real)
- CV: flagship vs other projects + portfolio link; capabilities: CI is now real
- "Alternatives" line per product (what people use today); visitor feedback entry point

## Per app
### G5 DocuDesk ☑ 2026-11-26
Browse/filter by category; detected facts → save into custom fields; trash retention setting; per-folder permissions (after G1 roles).
Built: migration 006 (dd_documents.category set by the built-in classifier at upload and new versions, backfilled lazily, updated by
insights; dd_folders.restricted; dd_settings.trash_days 7–365) · category chips with counts (?category=, also a saved-view filter) ·
"Save as field" on each detected fact (fieldKey: "Kind: context" → "Kind (context)", ≤ 40 chars; same key on server and page) ·
trash retention form for owners/admins in the Trash view, every "N days" text follows it · per-folder permissions: one SQL rule
(seesRestricted() reads the session; no session = public share link = explicit grant) on list, search, open, file download,
versions, Ask passages, counts, tags, activity, CSV export; moving/uploading into a hidden folder refused; Ctrl+K quick search skips
restricted folders for everyone (documented trade-off). Tests: apps/docudesk/tests/e2e-g5.mjs 6/6 incl. a real member account that
cannot list/search/open/download/export/Ask the restricted document, with an owner control that can · fields.test.ts 2 ·
DocuDesk e2e 22/22 · e2e-command green · changelog 1.5; case-study "future" updated.
### G6 HelpDesk Lite ☑ 2026-11-26
Stored category + filter by tag/category; editable SLA targets; ticket templates; auto-assign rules by category.
Built: migration 005 (hd_tickets.category, hd_settings targets 1–336 h, hd_templates, hd_assign_rules) · lib/settings.ts · category set at
creation (chosen or classify(subject + message)), backfilled, editable on the ticket (event "changed category to …"); inbox category +
tag chips (?category= / ?tag=) · reply-time targets on /app/settings (owners/admins; must not get longer as priority rises), used by badges,
escalation (its message names the target) and the overview · lib/sla.ts pure (slaState(t, now, hours)), moved out of server-only
tickets.ts so it is unit tested · auto-assign: no assignee chosen → the category's rule (member who can reply) assigns it, with an
"Assignment rule" event and an "assigned" notification (inside the creation transaction) · templates (≤ 30) managed in Settings,
"Start from a template" on New ticket fills subject/message/priority/category; New ticket also offers a category. Tests:
apps/helpdesk/tests/e2e-g6.mjs 7/7 (incl. an overdue badge from a 2-hour target on a 150-minute-old ticket) · sla.test.ts 3 ·
HelpDesk e2e 23/23 · lint + typecheck clean. Help FAQ no longer quotes fixed hours.
### G7 TeamBoard ☑ 2026-11-26
Project goals; cycles (sprints); workload rebalance suggestions; automation rules ("when moved to Done, then …"); role dashboards; team activity analytics.
Built: migration 004 (tb_goals, tb_cycles, tasks.goal_id/cycle_id, tb_rules) · lib/g7-rules.ts pure (goalHealth done/late/at-risk/
on-track, cycleState + cyclePace "behind" when time runs 20 points ahead of work, checkCycleDates, describeRule, rebalance — moves
only not-started, unblocked, non-high tasks from the busiest to the least busy until the gap ≤ 2, due-within-a-week counts double —,
weeklyActivity + median days created→done, impossible pairs skipped) · lib/g7.ts + lib/dashboard.ts · project page: one-line strip
(goal pills with %, cycle chips that filter every view, "Manage goals and cycles" with cards/forms) — the first version pushed the
board below the fold and the existing drag test caught it · Automations popover (rules run inside moveTask's transaction, logged as
"Rule", assignment notified after commit) · task panel Goal/Cycle · /app/dashboard by role: owner/admin team view (workload,
rebalance with one-click Move, 8-week chart, goals at risk, current cycles), member "My dashboard", viewer project health · demo
seed: goal, Sprint 12, "Done → label shipped" rule, realistic created_at history (chart and median were 0 before). Tests:
apps/teamboard/tests/e2e-g7.mjs 8/8 (real member/viewer accounts) · g7.test.ts 10 · TeamBoard e2e 28/28 · lint clean.
### G8 ClientSpace ☑ 2026-11-26
Notifications; search; several projects per client; agency brand settings (logo, name); client onboarding flow; permissions (after G1).
Built: notifications already came in G2e (client decisions now go only to people who can see that client) · migration 003-g8
(cs_projects + project_id on approvals/milestones/requests/tasks/files, cs_brand, cs_access, clients.restricted/can_approve/
access_set/shared_at/welcomed_at) · lib/g8-rules.ts pure (KITS, canSee, setupSteps, welcomeNote, brandName, logoError) · lib/g8.ts
(visibleSql on every agency read path: list, client, queue, dashboard, approval, file; audience for notifications; projects from a kit;
brand with PNG/JPEG/WebP logo ≤ 300 KB, SVG refused; setup state) · project bar on the client page (filters every list, new items go
into the picked project, finish/reopen) · /app/c/[id]/setup checklist (project → access → copy welcome note → client opens portal),
new clients land there · Access tab (everyone / chosen teammates; client can approve or view only, enforced in decide()) · /app/brand
with preview; portal shows agency name, logo and accent, a one-time welcome card, per-project progress, view-only note · search adds
Approvals, Projects, Files (restricted clients left out). Tests: apps/clientspace/tests/e2e-g8.mjs 10/10 · g8.test.ts 3 · ClientSpace
e2e 17/17 · command/help/notify/lists green · 325 unit · lint clean.
### G9 BookFlow ☑ 2026-11-26
Custom booking-form questions; resources (rooms/equipment); slot and rebooking suggestions.
Built: migration 004-g9 (bf_questions, bf_resources, bf_service_resources, bookings.answers jsonb + resource_ids) · lib/g9-rules.ts
pure (parseOptions, questionsFor, validateAnswers, fullIntervals, resourcesFree, resourceBusy with group sessions joinable at their
start, nearestSlots, rebookDue by median gap 7–180 days) · resources inside the slot maths for days, slots, online booking, owner
booking and moves, and customer reschedule (busyAll) · questions on Services (every service or one; short/long/pick one/yes-no;
required; reorder) checked on the server, answers on the calendar drawer · /app/resources (rooms/equipment, how many at once) and
"Needs" per service · booking page: "Soonest free" times, "Close to the time you wanted" after a time was just taken · change page:
"Closest to your current time", one click to move · Customers: "Due to rebook" with a free time and a note to copy (nothing sent).
Fixed on the way: two old e2e steps raced (first Thursday may be full; navigate before the cancel saved). Tests:
apps/bookflow/tests/e2e-g9.mjs 8/8 · g9.test.ts 8 · BookFlow e2e 22/22 · command/help/onboarding/notify/lists green · 333 unit · lint clean.
### G10 StockPilot ☑ 2026-11-27
Product variants (size/colour); barcode field + scan/lookup; demand trend view.
Built: migration 004 (sp_products.parent_id, options jsonb, barcode + unique per workspace) · lib/g10-rules.ts pure (parseOptions/combos
max 3 options × 50 variants, variantSku, GS1 check digit for EAN-13/UPC-A/EAN-8, other codes accepted as own labels, weeklySeries +
demandTrend: last 4 full weeks vs 4 before, ±20%, this partial week excluded) · lib/g10.ts (addVariants refuses a product holding stock
or on open orders and skips existing combos; lookupCode by barcode or SKU; productDemand/demandTrends with families added up) · a
variant is its own product (own SKU/stock) so orders, counts and the ledger are unchanged; a group (product with variants) shows family
totals and is kept out of order pickers, counts, transfers, returns, corrections, reorder drafts and overview planning · Products list
indents variants under their group, search matches barcode · /app/products/scan (USB/Bluetooth scanner = type + Enter; camera via
BarcodeDetector where the browser has it; unknown code → New product with the barcode filled in) · /app/demand (12-week bars, trend
filter tabs) + Demand trend card on every product · Permissions-Policy camera=(self) · demo: Barista T-shirt S/M/L (M rising, S falling),
EAN-13 on every product, sales now every 7 days over 10 weeks (so plain products read Steady).
Tests: apps/stockpilot/tests/e2e-g10.mjs 12/12 · g10.test.ts 9 · StockPilot e2e all green (breakage alert moved to 2 days ago after the
history change) · e2e-lists + e2e-command stockpilot green · lint + tsc clean.
### G11 DataClean Studio ☑ 2026-11-27
Manual column mapping screen; filter by column/value; timestamped processing history; schema change between two uploads; larger files in chunks.
Built: two new recipe steps in lib/clean.ts — "map" (output columns in order; rename, reorder, leave out, add empty; checks follow
renamed columns; works in saved recipes via recipeColumns/adaptRecipe/fitRecipe) and "filter" (contains / does not contain / is exactly
/ empty / not empty, ignoring capitals) · lib/g11-rules.ts pure (nameMatch: same name, synonyms, near spelling; suggestMapping;
readMappingForm; schemaDiff: removed / probably renamed / type changed / added / reordered + row counts; partsFor) · migration 003
(dc_history with the recipe snapshot per entry, dc_upload_parts) · lib/g11.ts (logHistory keeps newest 200, historyEntry, savePart:
other workspaces' uploads refused, stale parts cleared after a day, 24 MB cap) · /app/d/[id]/map (from this file, a typed target list,
or a saved recipe's output columns) · /app/d/[id]/history (UTC to the second, who, rows after, steps; Restore = logged too) ·
/app/d/[id]/compare (default: other upload with the same name stem) · grid filter by column + "Keep only these rows…" through the
preview · upload box sends files over 1 MB in 1 MB parts with progress and one retry per part; limits now 24 MB / 100,000 rows ·
uploads, steps, undo, start over, recipes, mapping, renames and downloads all write history; demo seeded with history.
Tests: apps/dataclean/tests/e2e-g11.mjs 11/11 (incl. a 3.3 MB file in 4 parts) · g11.test.ts · DataClean e2e 18/18 · 51 unit in
the app + search check · lint + tsc clean.
### G12 InvoiceFlow ☑ 2026-11-27 (G12a ☑, G12b ☑, G12c ☑)
Invoice templates; one payment split across invoices; reconciliation (match bank CSV lines to payments); currency per client/invoice; reports with date range + export; invoice summary + outstanding summary; data extraction from an uploaded invoice.
G12c built: lib/g12c-rules.ts pure (readBill: vendor = first name-like line, invoice number, issue date, total = "Total"/"Grand
total" first and "Amount due" only as a fallback with zero amounts skipped — a paid bill says "Amount due 0.00" —, tax line but not a
VAT/tax number, currency from symbol or code; tidyBill checks any reader's values: real calendar dates only, no future date, positive
whole cents, tax below total) · lib/g12c.ts (text from PDF via unpdf — already in the workspace for DocuDesk —, or .txt; scans and
photos refused with a reason; Claude structured output when a key is set, else the built-in reader; warns when the two readers'
totals differ, and when the bill's currency is not the business currency, then leaves the amount for the person) · Expenses: "Read a
bill" shows what was read and what is missing, then the usual expense form opens filled in; nothing is saved until "Add expense"; the
file is not kept · lockfile synced (unpdf + app versions that had drifted).
Tests: apps/invoiceflow/tests/e2e-g12c.mjs 5/5 (text bill, other currency, a real invoice PDF whose total must match, missing values,
refused file) · g12c.test.ts 6 · InvoiceFlow e2e 25/25 · 39 unit in the app · lint + tsc clean.
Split again: **G12b** = reconciliation + reports + summaries; **G12c** = data extraction from an uploaded invoice.
G12b built: migration 005 (iv_bank_imports, iv_bank_lines unique per date+amount+text+currency, one line per payment) · lib/g12b-rules.ts
pure (parseBankCsv finds Date/Description/Amount or Paid-in columns by name, ; , or tab, day- or month-first dates, keeps money in only;
suggestMatches: recorded payment with the same amount within 7 days, else an open invoice whose balance equals the amount or whose
number is in the text (part payment allowed, never more than owed); invoiceSummary / outstandingSummary per currency with aging and
largest clients; validRange; csvRows spreadsheet-safe) · lib/g12b.ts (importStatement skips duplicates; matchToPayment; recordFromLine
records a payment dated from the line inside a locked transaction that re-checks the line and the invoice's paid amount; ignore / undo
keeps the payment and removes only the link; reportData) · /app/bank (import, To match / Matched / Ignored tabs, every match is a
person's click with the reason shown) · /app/reports (range, issued / received / expenses, invoice summary, owed at the end of the range,
4 CSV downloads via /api/report, 401 when signed out) · demo statement with 3 lines.
Tests: apps/invoiceflow/tests/e2e-g12b.mjs 9/9 · g12b.test.ts 8 · InvoiceFlow e2e 25/25 · e2e-g12a 9/9 · 49 unit · lint + tsc clean.
Split: **G12a** = currency per client/invoice + templates + one payment split across invoices · **G12b** = bank-CSV reconciliation +
date-range reports with export + invoice/outstanding summaries + data extraction from an uploaded invoice.
G12a built: migration 004 (iv_clients.currency, iv_invoices.currency backfilled, iv_templates, iv_receipts + iv_payments.receipt_id) ·
money.ts sumByCurrency / isCurrency / allocatePayment / checkSplit (pure) · a new invoice takes the credited/estimate invoice's currency,
else the client's, else the business default; a credit note keeps its invoice's currency; recurring drafts copy the template's;
load() falls back to the business currency for rows written without one · every screen, the PDF, the public link and reminder
drafts use the invoice's currency; lists and client totals add per currency and never convert; the overview headline stays in the
business currency with other currencies listed beside it · templates: save an invoice's lines + notes, "From template" on Invoices
(choose a client → its currency) · one payment across invoices on the client page: split oldest due first, editable, must add up
exactly and stay within each balance; balances are read before the transaction and paid amounts re-checked inside it ·
demo: Atelier Nord GmbH (EUR) with two open invoices + "Monthly care plan" template.
Tests: apps/invoiceflow/tests/e2e-g12a.mjs 9/9 · g12a.test.ts 4 · InvoiceFlow e2e 25/25 (its expected invoice numbers and reminder
counts moved because the demo now has two euro invoices, one overdue) · lint + tsc clean.
### G13 BugBoard ☑ 2026-11-27
Page URL field; console/network evidence on the public form; reproduction templates; developer handoff (copyable summary); severity/label classification + troubleshooting suggestions.
Built: migration 003 (bb_bugs.page_url / console_log / network_log, bb_templates per project or shared) · lib/g13-rules.ts pure
(cleanPageUrl: http(s) only, no user:password or fragment, secret query values → REDACTED; redact: auth/cookie headers, bearer
tokens, JWTs, sk-/pk- keys, password/token/api_key values, long hex; parseEvidence: repeated console errors counted, warnings skipped,
failed requests 4xx/5xx from "METHOD url status", "status … METHOD url" and Chrome's "Failed to load resource" (address before or
after); classify: severity + up to 4 labels each with a reason; troubleshoot: CORS, stale chunks, missing values, mixed content, CSP,
storage, 401/403/404/413/400/422/429/5xx; handoff Markdown with only the report's facts and "Not given" where missing;
validTemplate) · createBug cleans the URL and redacts logs before saving (20,000-character cap) · new-bug and public forms: page
address, "Start from a template", optional "Console and network details" with DevTools how-to · bug page: page link
(noopener/nofollow), evidence panel, "Check first" hints, developer handoff (copy + .md download), suggested classification applied
only by "Apply suggestion" (keeps every other field, recorded in history) · Projects: reproduction templates list/add/delete ·
demo: the login bug has a page URL + evidence; 2 templates.
Tests: apps/bugboard/tests/e2e-g13.mjs 8/8 · g13.test.ts 9 · BugBoard e2e 22/22 · e2e-lists + e2e-command bugboard green · 54 unit
· lint + tsc clean.
### G14 FormForge ☑ 2026-11-27 (G14a ☑, G14b ☑)
G14b built: lib/g14b-rules.ts pure (statuses New → Needs approval → Approved / Rejected → Done, Reopen; applyMove: approve/reject only
by the assigned person or an owner/admin, a reason to reject, never on a response you sent yourself; parseTags; checkRoute validates
question, condition, value, member, one tag, and that the rule does something; routeResponse: all matching tags, first matching
assignee, approval if any matching rule asks) · migration 005 (ff_submissions.status / assignee_id / tags / submitted_by, ff_routes,
ff_response_events) · lib/g14b.ts (routeNew runs inside the submit transaction and writes a history line; assignee who left the
workspace is ignored; moveResponse locks the row; asking for approval notifies the approver or the team; assign / tags with history;
counts for chips) · submit() records submitted_by on members-only forms · Answers tab: status chips with counts, tag chips, Status /
Tags / Assigned columns, # opens /app/f/[id]/r/[n] (answers, decision with note, assign, tags, history) · Share tab: Routing rules list
+ "When … then assign / tag / ask for approval" · demo: rule on Customer feedback (≤ 2 stars → Alex Morgan + #unhappy, applied to the
existing answers), approval queue on Product day sign-up.
Tests: apps/formforge/tests/e2e-g14b.mjs 6/6 (incl. a real second member who is not assigned sees no Approve, with the assigned
approver as positive control) · g14b.test.ts 5 · FormForge e2e 22/22 · e2e-g14a 9/9 · 63 unit · lint + tsc clean.
Dev trap met again: stale Turbopack cache → landing page reloaded forever (308 "Compiled" on a fresh server, no file changed);
fixed by moving apps/formforge/.next/dev to F:\_p10-moved\ and restarting (0 "Compiled").
Drag-and-drop question order; private forms (password / signed-in); length/pattern validation; reusable field groups; submission routing rules; response status pipeline + approvals; tag single responses.
Split: **G14a** = drag-and-drop order + length/format rules + reusable groups + private forms · **G14b** = submission routing rules
+ response status pipeline with approvals + tags on single responses.
G14a built: lib/g14-rules.ts pure (PATTERNS = fixed presets only — digits, letters, letters+digits, phone, web address, US ZIP, UK
postcode — so no typed regex can hang the server; formatProblem counts characters not bytes; reorder; instantiateGroup gives new ids,
keeps rules inside the group, drops rules pointing outside; ACCESS public/password/members) · fields.ts: minLength/maxLength (short ≤300,
long ≤5000) and pattern (short only) checked in checkDesign and enforced in checkAnswers · migration 004 (ff_forms.access +
password_hash, ff_groups unique per name) · lib/g14.ts (salted scrypt hash, never sent to a browser; unlock: 5 tries / 10 min per
network and form, httpOnly cookie scoped to /f/<token> for 12 h that stops working when the password changes; members = signed in to
the same workspace; canAnswer used by the page AND again in submit(); groups save/list/delete) · builder: drag handle (dragged
position kept in a ref because drag events can arrive before React re-renders; ↑/↓ kept for keyboards), min/max length and answer
format controls, tick questions → "Save N ticked as a group", saved groups with Insert/Delete · Share tab: "Who can answer" ·
public page: password prompt or "Members only" · demo group "Contact details".
Tests: apps/formforge/tests/e2e-g14a.mjs 9/9 (drag uses dispatched dragstart/dragover/drop: the headless browser starts no native drag
from mouse moves — checked with a probe) · g14a.test.ts 7 · FormForge e2e 22/22 · 58 unit · lint + tsc clean.
### G15 OutreachOS ☑ 2026-11-26
Filters: experience, salary, location, role, freshness (posting date + stale flag); company records (website, background, hiring status, verification); resume drafts (approved like cover letters); interview rounds; reply drafts; timed mock-interview practice; offer time-zone overlap; response rate per source/type; daily application limit. Public job APIs = network, only from sources whose terms allow it.
Built: migrations 006 (jobs.posted_on, profile.daily_limit, oo_companies + jobs.company_id) and 007 (draft kinds resume/reply, oo_rounds,
oo_practice) · lib/g15-rules.ts pure (parseSalary per currency/period → yearly, never converted; detectPosted; freshness, stale > 30 days;
passes/readFilters; overLimit; responseRates with no % under 3) · lib/g15.ts (syncCompanies links saved/demo jobs, saveCompany "verified"
needs a note, daily limit checked in moveStage incl. bulk, rates) · "More filters" on Jobs, freshness/Stale badges, posting date read
from the post and editable (no future dates) · Companies list + detail · Response rates card + "today N of limit" on Pipeline · resume
draft (proven skills first, proving projects) and reply draft (by the latest reply's kind; none for auto-replies) through the same
claims check, and approval refused while [placeholders] remain · interview rounds with outcomes · timed practice (timer, limit, notes,
log) · offer hours shown in IST with workable / hard-to-sustain. Not built on purpose: public job APIs (network; only with sources whose
terms allow it — the owner's call at launch). Tests: apps/outreachos/tests/e2e-g15.mjs 12/12 · g15.test.ts 9 · OutreachOS e2e 23/23 ·
322 unit · lint clean.

## Suggested order
G1 (security first) → G3 + G4 (what hiring managers read) → G2 → G5–G7 flagships → G15 → G8–G14.

## Status 2026-11-27: every G stage (G1–G15) is built ☑
Not yet done, on purpose (owner's order): account setup (final name → domain → app Gmail → GitHub repo → Vercel per app → one
Supabase; see docs/BUILD.md "At account setup"), then ONE full test of all 11 apps + every shared browser script (the other apps' full
e2e were not all re-run after G1, and drag-and-drop in FormForge should be tried by hand once in a normal browser).
