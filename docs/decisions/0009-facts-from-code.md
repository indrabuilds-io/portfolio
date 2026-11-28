# 0009 — Every number is counted from the code

**Situation.** Portfolios often show numbers nobody can check.

**Decision.** `scripts/portfolio-facts.mjs` reads tables from migrations, screens and API routes from the file system, server actions
and their session checks from `app/actions.ts`, and test counts from the test files. The site and every README are generated from
that file; a unit test fails when a README is stale.

**Cost.** Text written by hand (problem, workflow, limits) still needs care; numbers cannot drift.
