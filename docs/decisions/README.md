# Decision records

Short notes on choices that shape the code: the situation, the decision, and what it costs. Newest last.

| # | Decision |
|---|---|
| [0001](0001-monorepo-shared-core.md) | One monorepo, one shared core package, one Next.js app per product |
| [0002](0002-postgres-full-text-not-vector-db.md) | PostgreSQL full-text search instead of a vector database |
| [0003](0003-ai-optional-with-built-in-fallback.md) | AI is optional; every feature has a free built-in method and a guard |
| [0004](0004-own-auth-not-auth-service.md) | Own sign-in (scrypt + hashed session tokens) instead of an auth service |
| [0005](0005-pglite-for-development.md) | Embedded PostgreSQL (PGlite) for development and CI |
| [0006](0006-humans-approve-external-actions.md) | A person approves anything that leaves the app |
| [0007](0007-no-loading-tsx.md) | No loading.tsx under /app |
| [0008](0008-logical-json-backups.md) | Logical JSON backups that restore without superuser rights |
| [0009](0009-facts-from-code.md) | Every number in docs and on the site is counted from the code |
