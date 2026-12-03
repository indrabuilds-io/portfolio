# UI/UX GAPS — owner's "ui ux looks master plan" vs the code (audit 2026-11-27)

Source: `Downloads\for job 10 in 1 webapps AI-NATIVE DEVELOPER PORTFOLIO\ui ux looks master plan AI-NATIVE DEVELOPER PORTFOLIO.txt`
(1,253 lines, 19 parts) + the board image `Downloads\DevSuite AI_ Global Product Portfolio.png` (25 screens).
Method: the plan was read in full; the code was checked item by item (home site, the shared `Landing` component and all 11
landing pages, the shared shell, all 11 dashboards, the design system). Scores: done = 1, partial = ½, missing = 0.
Status: ☐ planned · ☑ done (tests green).

## Where we stand

| Area (plan part) | Score | Notes |
|---|---|---|
| Portfolio homepage (3) — 26 checks | **54 %** | 10 done, 8 partial, 8 missing |
| Product landing pages (4) — 15 sections × 11 apps | **24 %** | all 11 use ONE shared `Landing` (packages/core/src/ui/shell.tsx:259): hero, 6 cards, tech chips, footer only. S4 How it works, S6 Problems, S7 Benefits, S10 Why, S14 FAQ, S15 Final CTA missing everywhere |
| Shared dashboard shell (5.1) — 10 checks | **50 %** | no collapsible sidebar / top bar / tooltips / toasts / loading states / workspace picker in shell / shared AI slot |
| Product dashboards (6) — 84 priorities | **61 %** | best: BookFlow 7/8, StockPilot 6/8; weakest: DataClean 2/8, FormForge 4/8, OutreachOS 4/8 |
| Design system, motion, mobile, a11y (7, 8, 12, 13) | **≈ 60 %** | themes, focus, reduced motion, command palette done; fonts not loaded, no spacing/motion tokens, no tooltip/toast/drawer/modal components, one breakpoint |
| **Overall (weighted)** | **≈ 45 % done → ≈ 55 % left** | |

Already strong (keep): honest copy (no fake numbers), light/dark, Ctrl+K command centre, help, notifications, preferences,
team/roles, export/delete, error + 404 pages, focus-visible, skip link, reduced motion, 19-section case studies.

## Owner items (not code) — needed for 100 %
- Final suite/brand name (the board says "DevSuite AI"; code uses the personal name).
- GitHub, repo, email, LinkedIn (all empty → GitHub links, proof section and contact form are switched off).
- Domain: one-domain paths `/docudesk`, `/helpdesk`… are set at deploy (rewrites/multi-zones); today each app runs on its own port.
- Demo videos (slots exist, `P10_VIDEO_*` empty) and any pricing decision (else landing pages say "free demo, not sold yet").

## Stages (suggested order — design system first, so every later stage uses it)

### U1 Design system base ☑ (2026-11-27: iOS palette, light default, shared components)
Load Inter (self-hosted via next/font/local, no runtime network) + numeric typography; spacing / motion / breakpoint tokens;
shared Toast, Tooltip, Drawer, Modal, Dropdown, Tabs (role=tablist), Skeleton components; loading.tsx skeletons where they
do not remount client state (see the loading.tsx trap); light as default with dark toggle kept; second breakpoint (tablet)
and a global overflow guard.

### U2 Shared app shell ☑ (2026-11-27; hide/show side menu added 2026-12-02)
Collapsible sidebar (remembered), desktop top bar (product, search/Ctrl+K, notifications, help, profile, workspace picker),
dashboard welcome strip (name + what changed), shared Recent-activity widget, Empty states with an action in every app,
contextual AI slot (only where an app already has AI).

### U3 Portfolio homepage ☑ (2026-11-27; Apple redesign of tour, suite and products 2026-12-02)
Nav: Home, Products, Engineering, Case Studies, About, GitHub, Resume, Contact + one primary CTA; real mobile menu.
Hero: "One Domain. 11 Independent Products.", product preview composition (real screenshots), CTA "Explore My Work" +
GitHub/Resume. Featured cards: add "who it helps". New "How I Build Software" section (8 steps). Interactive product
walkthroughs (screenshot step-through, no video needed). Case studies: SVG architecture diagram + real screenshots.
"Technical proof" section (repo docs: README, SECURITY, OPERATIONS, decisions, test counts from facts.json). Brand name
from one setting.

### U4 Product landing pages (all 11, one component + per-app content) ☑ (2026-11-27; Apple sections + showcase 2026-12-02)
Extend the shared Landing to the 15-section sequence: section nav (Features, How it works, Use cases, Integrations,
Pricing, Sign in, Get started); hero "who it is for"; S3 step-through demo of the main workflow; S4 How it works
(Input → Intelligence → Workflow → Action → Result); S5 screenshot gallery; S6 problems; S7 benefits (no numbers);
S8 grouped capabilities; S9 AI & where you stay in control; S10 why this product; S11 integrations (real ones only,
planned ones labelled); S12 trust & security (from each app's real features); S13 "free live demo — not sold yet"
(honest pricing block); S14 FAQ (reuse each app's help FAQ); S15 final CTA. Content per app in `apps/<app>/lib/landing.ts`.

### U5 Product dashboards ☑ (2026-11-27, all 11, each app e2e green) (each app's own hierarchy, missing priorities from plan part 6)
- DataClean (2/8): quality overview, processing history, duplicates, validation issues, export history, Safe Preview entry.
- FormForge (4/8): submission trends, response management (pipeline counts), approvals waiting, export.
- OutreachOS (4/8): follow-ups, interviews, missing skills, portfolio evidence matches.
- BugBoard (4/7): release tracking, reproduction status, resolution progress.
- ClientSpace (4/7): recent files, project progress, milestones.
- DocuDesk (5/8): processing status, activity, Ask-all-documents box on the dashboard.
- HelpDesk (5/7): team workload, AI reply entry.  TeamBoard (5/7): workload, blocked list.
- InvoiceFlow (5/8): recent payments, recurring, reminders due.  StockPilot (6/8): suppliers, discrepancies.
- BookFlow (7/8): resources.

### U6 Motion, mobile and accessibility QA ☑ (2026-11-29: QA crawl on all 11 apps + home, static and detail pages; all changed suites + FormForge + home e2e green)
Purposeful transitions (dialogs, drawers, toasts, page), mobile-specific navigation and tables on every screen, axe +
keyboard pass on every page, screenshots at 3 widths in both themes; fix what fails.

## Out of scope / skipped on purpose
- "Plan for international localization" (part 14): English only, per the owner's rule.
- Usability testing with real users and drop-off monitoring (part 15): owner task after launch (usage events already exist).
