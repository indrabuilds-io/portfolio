# 0003 — AI is optional; built-in method first; guards on every output

**Situation.** A public portfolio demo must cost nothing to run, and AI answers can be wrong.

**Decision.** Every AI feature has a free built-in method (rules, extraction). With `ANTHROPIC_API_KEY` Claude is used, capped at
20 calls per workspace per hour and 300 per server per day. Output passes a guard before it is shown: citations must point at
retrieved passages, facts must appear in the text, duplicate links must come from our candidate list, drafted forms must pass the
same design check, drafts get a claims check. Guards have recorded-output tests (`tests/ai-eval.test.ts`).

**Cost.** Built-in methods are simpler than a model. The screen always says which one answered.
