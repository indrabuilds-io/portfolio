# Engineering conventions

## Code layout (every app)
- `lib/` — business rules as **pure functions** (no database, no request) with unit tests in `tests/*.test.ts`;
  database code in separate `*-data.ts` / module files that call the rules.
- `lib/schema.ts` — ordered migrations (`001`, `002`, …). Never edit a shipped migration; add a new one.
  Every table has a short prefix (`dd_`, `hd_` …) and `workspace_id … on delete cascade`.
- `app/actions.ts` — server actions. Every action that changes data starts with `auth.requireEditor()`;
  read-only pages use `auth.requireSession()`. Anything exported from a `"use server"` file is callable from the browser,
  so helpers that take trusted ids live in `lib/`, not there.
- `app/account-actions.ts`, account page, `/forgot`, `/reset/[token]`, `/invite/[token]`, `instrumentation.ts`,
  `/api/health` — identical in every app; the logic is in `packages/core`.

## Data rules
- Every query filters on the session's workspace id. Ids that come from the browser are checked against it.
- Inside `sql().begin(tx)` use only `tx` (the dev pool has one connection; an outer `sql()` call would wait forever).
- JSON columns: pass `sql().json(x)`, never `${JSON.stringify(x)}::jsonb` (that stores a string).
- Money in whole cents; dates that are days (due dates, calendars) as `YYYY-MM-DD` in UTC.

## UI rules
- Forms: React 19 resets a form after an action. Remount with returned values using `key`, and use
  `useResetKey(state)` (core) to clear a form after a save — never `Math.random()` / `Date.now()` in render
  (the server and browser would render different HTML).
- Give every control a unique accessible name (`aria-label` on selects inside labels; tests use these names).
- Values only the browser knows (time zone, screen size, user agent) are read in an effect after hydration — that is why
  the lint rule `react-hooks/set-state-in-effect` is off.
- No `loading.tsx` under `/app`: it remounts client components after `revalidatePath(…, "layout")` and wipes their state.
- Every screen works in light and dark mode, with reduced motion, and has a skip-to-content target (`<main id="main">`).

## AI rules
- Every AI feature has a free built-in method and works without a key; the screen says which one answered.
- Model output is checked before it is shown (citations must point at real passages, claims must match the profile,
  links only to candidates we supplied). A person approves anything that leaves the app.
- Guard functions have unit tests with recorded good and bad model outputs (`tests/ai-eval.test.ts`).

## Testing
- Unit tests (Vitest) for every rule module: `npx vitest run`.
- Browser suite per app (`apps/<app>/tests/e2e.mjs`): clicks through real flows in a fresh demo workspace and fails on
  any console error. Restart the app before running suites that hit public rate limits (HelpDesk, FormForge, security).
- `scripts/e2e-shared.mjs` (account page, 404, skip link on all apps) and `scripts/e2e-security.mjs` (G1 security).
- CI runs lint, typecheck, `npm audit`, unit tests, then builds each app and runs its browser suite on the production build.

## Docs that must stay true
- Numbers on the site and in READMEs come from the code: `node scripts/portfolio-facts.mjs && node scripts/readmes.mjs`.
  A unit test fails when a README is stale, or when an app's `package.json` version is not its latest changelog version.
- Decisions that shape the code are recorded in `docs/decisions/`.
