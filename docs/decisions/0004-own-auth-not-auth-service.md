# 0004 — Own sign-in instead of an auth service

**Situation.** Eleven apps on free tiers; no paid auth plan; the code should show how sign-in works.

**Decision.** scrypt password hashes, random session tokens stored only as SHA-256 hashes, httpOnly cookies, rate limits,
optional TOTP two-step sign-in, invites with roles, reset links — all in `packages/core/src/auth.ts` with tests.

**Cost.** No social sign-in yet and no email delivery until an email service is connected; invite and reset links are shown to copy.
