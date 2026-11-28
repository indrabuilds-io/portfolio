# Security

## Reporting a problem
Please report security issues privately to the email on the portfolio site's Contact section, not in a public issue.
Include the app, the steps to reproduce and what you expected. You will get a reply within 3 working days.
These are portfolio products with demo data; please do not test against other people's accounts.

## How the apps protect data
All 11 apps share `packages/core`, so these apply everywhere:

| Area | What is done | Where |
|---|---|---|
| Passwords | scrypt with a random salt per password; compared in constant time | `packages/core/src/auth.ts` |
| Sessions | 32 random bytes in an httpOnly, SameSite=Lax cookie (Secure in production); only the SHA-256 hash is stored | `auth.ts` |
| Guessing | sign-in paused after 8 attempts per email or 40 per network in 15 min; limits on sign-up, reset, invites, public forms | `auth.ts`, `limit.ts` |
| Two-step sign-in | optional RFC 6238 codes; session starts only after the code; 5 wrong codes end the attempt | `totp.ts`, `auth.ts` |
| Password reset | single-use link, valid 1 hour, same answer for unknown emails, all sessions end after a reset | `auth.ts` |
| Teams | roles owner / admin / member / viewer; every changing action calls `requireEditor()`; last owner protected | `roles.ts`, each `app/actions.ts` |
| Tenant isolation | every query filters on the session's workspace id; ids from the browser are never trusted alone | each `lib/*.ts` |
| Uploads | type decided from the file's bytes, size caps, scripts (SVG/HTML) refused, served as downloads with `nosniff` and a sandbox policy | `lib/filetype.ts`, file routes |
| Headers | Content-Security-Policy on pages (own scripts/styles/images, no plugins, same-site frames), HSTS in production, nosniff, Referrer-Policy, X-Frame-Options | each `next.config.ts` |
| Public links | random tokens (share links, portals, invites, resets) with expiry and revoke | per app |
| AI | optional; user text wrapped in tags and treated as data; outputs checked (citations, claims, candidate lists); spending caps | `ai.ts` + per app |
| Webhooks (FormForge) | HMAC-signed; private and local addresses refused in production | `apps/formforge/lib/delivery.ts` |
| Audit | sign-in, failed sign-in, two-step, resets, team changes, export and deletion logged without personal details | `audit.ts` |
| Privacy | download my data (JSON, secrets hidden) and delete my account on every app | account page |
| Logs | one JSON line per server error; keys like password/token/secret are redacted | `log.ts`, `monitor.ts` |

## Known limits
- Rate limits live in memory per server instance (reset on restart); a shared store is needed at larger scale.
- Uploads are not scanned for malware and scanned PDFs are not OCR'd.
- No email is sent yet: invite and reset links are shown on screen to copy (reset links only outside production).
- `script-src` allows inline scripts because Next.js needs them; a nonce-based policy is a planned improvement.

Dependencies are audited in CI (`npm audit --audit-level=high`).
