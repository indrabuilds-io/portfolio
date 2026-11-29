# Operations: deploy, monitor, back up, respond, roll back

## Deploy (free tiers: Vercel Hobby + one Supabase project)
1. **Supabase** — one project. Copy the *transaction pooler* connection string → `DATABASE_URL`.
   Create one private storage bucket per app (`docudesk`, `helpdesk`, …). Copy the project URL → `SUPABASE_URL` and the
   service role key → `SUPABASE_SERVICE_ROLE_KEY` (server only, never in the browser).
2. **Vercel** — one project per app, root directory `apps/<name>`, framework Next.js, install command `cd ../.. && npm install` (repo root; `npm ci` fails on Linux because the Windows lock file lacks Linux-only optional packages).
   Environment variables per app: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `P10_PORTFOLIO_URL`,
   optional `ANTHROPIC_API_KEY`; BookFlow also `P10_URL_BOOKFLOW`. The portfolio site (`apps/home`) gets `P10_URL_<APP>` for each app.
3. **Domain** — subdomain per app (`docudesk.example.com` …) or paths; point DNS at Vercel. HSTS is sent in production.

**Live setup (2026-11-29):** Vercel account `indrabuilds-io` (Hobby), 12 projects `portfolio-<app>`, homepage on
`https://indrabuilds.com`, apps on `https://<app>.indrabuilds.com`. GoDaddy DNS: `A @ 216.198.79.1`, `CNAME www` and
`CNAME *` → `cname.vercel-dns.com`. Scripts (read the git-ignored `.env.live`, print no secrets):
`scripts/vercel-setup.mjs` (projects, settings, domains), `scripts/vercel-deploy.mjs [app…]` (deploy main),
`scripts/vercel-status.mjs`, `scripts/live-smoke.mjs` (Try demo on every live app), `scripts/check-live.mjs`,
`scripts/make-buckets.mjs`.
4. **First start** runs every migration automatically (core + app). Open each app once, then click **Try demo**.
5. **Uptime** — add a free uptime check on `https://<app>/api/health` every 5 minutes (also keeps the free database awake).
6. **Before announcing** — run the full test once against production: each app's `tests/e2e.mjs <url>`,
   `scripts/e2e-shared.mjs`, `scripts/e2e-security.mjs`.

## Monitor
- `/api/health` → `{"status":"ok","db":"ok","ms":…}` (503 + `degraded` when the database is unreachable).
- Server errors: `instrumentation.ts` → one JSON log line per error (`level`, `app`, `route`, `digest`; secrets redacted).
  Search Vercel logs for `"request_error"`. The error page shows the same `digest` as a reference users can send.
- AI calls that fail are logged as `ai_call_failed`; the feature falls back to its built-in method.
- Usage (anonymous, self-hosted): `DATABASE_URL=… node scripts/usage.mjs <app> [days]` — counts per event and screen shape.
  `core_events` stores only app, event name, path shape (`/app/doc/:id`) and time: no user, workspace, record id or typed text.

## AI usage and cost
- Every Claude call goes through `packages/core/src/ai.ts` (`claudeJson` / `claudeText`): `ai` flag, spend limits (20 per workspace per hour,
  300 per server per day), and one `core_ai_usage` row per attempt — feature, outcome, model, tokens, estimated cost. Never the prompt or answer.
- Owners and admins see the last 30 days on their Account page ("AI usage"), with thumbs up/down per feature, Claude vs built-in.
- Cost = Anthropic list price of the model that answered (`packages/core/src/ai-cost.ts`); update the table when prices change.
  The invoice is the real figure. A model missing from the table is counted as "not estimated", never guessed.

## Feedback from users
- `DATABASE_URL=… node scripts/feedback.mjs [app] [limit]` lists what people sent from the Help page (newest first).
- Demo feedback is stored without user or workspace (anonymous, survives the 24-hour demo reset). Feedback from real
  accounts is tied to the person: listed on their Help page, included in "Download my data", deleted with the account.
- Real quotes can go into the case studies (`feedback` in apps/home/lib/case-studies.ts) word for word, with what changed.

## Feature flags
- `DATABASE_URL=… node scripts/flags.mjs <app>` lists flags; `… <app> <flag> on|off|default` switches one. Apps notice within 30 seconds.
- `ai` (default on): off = that app's Claude features all use their free built-in method. Use it as a kill switch if the AI bill or
  an AI incident needs stopping without a deploy.
- `command_centre` (default on): the Ctrl+K command centre and keyboard shortcuts.

## Back up and restore
- `DATABASE_URL=… node scripts/backup.mjs backup` → `backup-<date>.json` (every table, every row).
  Run it weekly and before every migration-changing release; keep copies off the database host.
- Restore into an **empty** database: start each app once so migrations create the tables, then
  `DATABASE_URL=… node scripts/backup.mjs restore backup-….json` (one transaction: all or nothing).
- Files live in storage buckets, not in the backup; Supabase keeps them; download buckets separately for an off-site copy.
- The restore is tested on every CI run (`packages/core/tests/backup.test.ts`: types, foreign keys, self-references,
  generated columns, serial counters, refusal to restore twice).

## Incident response
1. **Notice** — uptime alert, error lines, or a user report with a reference `digest`.
2. **Contain** — if data could be exposed: turn the app off in Vercel (Pause) or roll back (below); rotate
   `SUPABASE_SERVICE_ROLE_KEY` / `ANTHROPIC_API_KEY` if a secret may have leaked; sessions can be ended for everyone with
   `delete from core_sessions where …`.
3. **Fix** — reproduce locally with the demo data, add a failing test, fix, run the app's suite + shared + security suites.
4. **Tell** — say on the app what happened and what users should do (for example reset their password); list it in the changelog.
5. **Learn** — write a short decision record if the fix changes how the code works.

## Roll back
- Code: Vercel → Deployments → previous deployment → *Promote to production* (instant, no rebuild).
- Database: migrations only add (new tables/columns), so older code keeps working after a rollback. If a release must undo
  data changes, restore the backup taken before it into a new empty database and point `DATABASE_URL` at it.
- Releases are tagged `<app>-v<version>` (version = latest changelog entry in the app's README).
