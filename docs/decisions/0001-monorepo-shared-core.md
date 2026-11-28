# 0001 — One monorepo, one shared core, one app per product

**Situation.** Eleven products need the same sign-in, database access, migrations, file storage, rate limits, audit log,
account page and design. Copying that code eleven times would mean fixing every bug eleven times.

**Decision.** npm workspaces: `packages/core` holds everything shared; each product is its own Next.js app in `apps/<name>`
with its own tables (short prefix), so each can be deployed and scaled on its own.

**Cost.** A change in core can affect all apps, so CI typechecks, unit-tests and browser-tests every app. Small identical files
(account actions, auth pages) are copied per app because Next.js routes must live inside each app.
