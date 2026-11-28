# 0008 — Logical JSON backups that restore without superuser rights

**Situation.** The free Supabase tier has no automatic backups, and the app role is not a superuser (no `session_replication_role`).

**Decision.** `scripts/backup.mjs` exports every table as JSON and restores parents first (foreign keys from `pg_constraint`),
self-references in a second pass, generated columns skipped, serial counters moved past restored ids, all in one transaction.
A test restores into a fresh database on every CI run.

**Cost.** Whole-database JSON is fine for small portfolio databases, not for gigabytes; files in storage are backed up separately.
