# Portfolio 10 — build status

One npm-workspaces repo. Shared code in `packages/core` (database, sign-in, demo mode, file storage, design system).
Each app lives in `apps/<name>` with its own tables (prefix per app) in one shared Postgres.

| # | App | Folder | Port | Status |
|---|-----|--------|------|--------|
| – | Portfolio home | apps/home | 9800 | built (contact links empty until account setup) |
| 1 | DocuDesk | apps/docudesk | 9801 | **built** — 12/12 browser checks pass (`node tests/e2e.mjs`) |
| 2 | HelpDesk Lite | apps/helpdesk | 9802 | **built** — 13/13 checks (run on a fresh server: form spam limit) |
| 3 | TeamBoard | apps/teamboard | 9803 | **built** — 15/15 checks incl. real drag and drop |
| 4 | ClientSpace | apps/clientspace | 9804 | **built** — 14/14 checks (agency side + client portal) |
| 5 | BookFlow | apps/bookflow | 9805 | **built** — 14/14 e2e (incl. same-time race) + 8 time-zone unit tests (`npx vitest run apps/bookflow`); fresh server: booking rate limit |
| 6 | StockPilot | apps/stockpilot | 9806 | **built** — 15/15 checks (stock ledger, can't ship without stock) |
| 7 | DataClean Studio | apps/dataclean | 9807 | **built** — 14/14 e2e + 13 unit (`npx vitest run apps/dataclean`); own CSV + XLSX reader/writer |
| 8 | InvoiceFlow | apps/invoiceflow | 9808 | **built** — 15/15 e2e + 5 unit; own PDF writer |
| 9 | BugBoard | apps/bugboard | 9809 | **built** — 15/15 e2e + 11 unit (`npx vitest run apps/bugboard`); public report form is rate limited |
| 10 | FormForge | apps/formforge | 9810 | **built** — 15/15 e2e + 8 unit (`npx vitest run apps/formforge`); public form is rate limited |

## Run one app locally
`cd apps/docudesk && npm run dev` — starts a local Postgres (PGlite, data in `.data/docudesk`) on port+1000 and Next on the app port.

## Recipe for a new app (copy DocuDesk)
- `lib/brand.ts` (name, icon, two accent colours, nav), `lib/schema.ts` (tables with a short prefix, all with `workspace_id … on delete cascade`),
  `lib/seed.ts` (demo data), `lib/auth.ts` (`createAuth`), `app/actions.ts` (sign-in actions + app actions; every action calls `requireSession()`).
- Pages: `/` Landing, `/(auth)/login`, `/(auth)/signup`, `/app/*` inside AppShell.
- `tests/e2e.mjs` click-through + `tests/hero-shot.mjs` for `public/shot-light.png`; copy the shot to `apps/home/public/<slug>.png` and set status "live" in `apps/home/lib/profile.ts`.

## AI features (optional key)
Shared helper `packages/core/src/ai.ts` (Claude `claude-opus-5-5`, low effort, structured JSON output, refusal fallback).
Off without `ANTHROPIC_API_KEY`: every feature then uses its free built-in method and says so on screen.
Spend guard: 20 AI calls per workspace per hour, 300 per server per day. User text is wrapped in tags and treated as data.
- DocuDesk: answers questions from your documents (`lib/ask.ts`).
- BugBoard: "AI triage" on a bug: priority + reason, likely duplicates (`lib/triage.ts`, rules in `lib/triage-rules.ts`). Claude can only link bugs from the candidate list.
- FormForge: "Summarize answers" on written questions: themes, counts, quotes (`lib/summary.ts`, rules in `lib/themes.ts`). Claude results saved in `ff_summaries` until new answers arrive.
- HelpDesk: "Draft reply" in the reply box (`lib/draft.ts`, rules in `lib/draft-rules.ts`). Never sends by itself; the built-in method never picks a saved reply that claims an action was done.

## At account setup (end)
Domain → Vercel project per app (root dir `apps/<name>`) on subdomains → one Supabase project:
`DATABASE_URL` (pooler), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (private bucket per app), `P10_PORTFOLIO_URL`, `P10_URL_<APP>` on home.
Optional `ANTHROPIC_API_KEY` for DocuDesk AI answers (works free without it). Add a free uptime ping so Supabase does not pause.
Fill name/email/GitHub/LinkedIn in `apps/home/lib/profile.ts`. Git repo + GitHub account later (owner's choice, not thereploi).
Portfolio site extras (G4), all in `apps/home/lib/profile.ts` or as env vars on home: `P10_URL_HOME` (site link on the CV);
`P10_FEEDBACK_URL` = share link of a short public "Portfolio feedback" form made in your own FormForge (falls back to email);
`P10_VIDEO_DOCUDESK` / `_HELPDESK` / `_TEAMBOARD` / `_OUTREACHOS` = 2–3 min demo videos (YouTube, Loom, Vimeo or .mp4/.webm; empty = hidden).
Real tester quotes go in `feedback` and real results in `cv.impact` — word for word, never estimates.
Home e2e: `P10_SKIP_DEMOS=1 node tests/e2e.mjs` checks the site without calling the 11 demos.

## READMEs (generated)
After changing an app: `node scripts/portfolio-facts.mjs` then `node scripts/readmes.mjs`. Written content lives in `apps/home/lib/products.ts`, `case-studies.ts` and `readme-notes.ts` (limits, roadmap, changelog). `apps/home/tests/readme.test.ts` fails when a README is out of date.
