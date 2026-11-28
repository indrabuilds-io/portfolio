# 0005 — Embedded PostgreSQL (PGlite) for development and CI

**Situation.** Running a real PostgreSQL per app on a laptop and in CI is slow to set up.

**Decision.** `scripts/dev.mjs` starts PGlite (PostgreSQL compiled to WebAssembly) behind a socket on the app port + 1000 and points
`DATABASE_URL` at it. Production uses the same SQL on Supabase.

**Cost.** One connection per dev database: inside a transaction only the transaction handle may be used. Pinned versions
(pglite 0.5.12 + socket 0.2.15) because older ones crashed on values over 64 KB.
