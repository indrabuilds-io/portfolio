/**
 * G13 rules (pure, unit tested): page URL, console/network evidence (with secrets removed), severity and label
 * suggestions, troubleshooting hints, and the developer handoff text. Suggestions are applied only by a person.
 */
import { SEVERITY_LABEL, type Severity } from "./meta.ts";

// ---------- Page URL ----------

const SECRET_PARAM = /^(token|access_token|id_token|refresh_token|api_?key|key|secret|password|pass|pwd|session|sid|code|auth|signature|sig)$/i;

/** http(s) only; user:password, fragments and secret-looking query values are removed. */
export function cleanPageUrl(raw: string): { url: string } | { error: string } {
  const s = raw.trim();
  if (!s) return { url: "" };
  if (s.length > 1000) return { error: "That page address is too long." };
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { return { error: "That page address is not valid (use https://…)." }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "The page address must start with http:// or https://." };
  u.username = ""; u.password = ""; u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (SECRET_PARAM.test(k)) u.searchParams.set(k, "REDACTED");
  return { url: u.toString().slice(0, 500) };
}

// ---------- Secrets in pasted logs ----------

const REDACTIONS: [RegExp, string][] = [
  [/\b(authorization|proxy-authorization)\s*:\s*[^\n]+/gi, "$1: [removed]"],
  [/\b(cookie|set-cookie)\s*:\s*[^\n]+/gi, "$1: [removed]"],
  [/\bbearer\s+[a-z0-9._~+/=-]{8,}/gi, "Bearer [removed]"],
  [/\beyJ[a-z0-9_-]{5,}\.[a-z0-9_-]{5,}\.[a-z0-9_-]{5,}/gi, "[token removed]"], // JWT
  [/\b(sk|pk|rk)[-_](live|test|ant|proj)?[-_]?[a-z0-9]{12,}/gi, "[key removed]"],
  [/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|pwd|session[_-]?id|sid)(["']?\s*[:=]\s*["']?)[^\s"'&,;]+/gi, "$1$2[removed]"],
  [/\b[a-f0-9]{40,}\b/gi, "[hex removed]"],
];

/** Removes things that should never be stored in a bug report: auth headers, cookies, tokens, keys, passwords. */
export function redact(text: string) {
  let out = text.replace(/\u0000/g, "");
  let removed = 0;
  for (const [re, to] of REDACTIONS) out = out.replace(re, (...m) => { removed++; return to.replace(/\$(\d)/g, (_, n) => String(m[Number(n)] ?? "")); });
  return { text: out, removed };
}

// ---------- Evidence ----------

export type Evidence = {
  errors: { message: string; count: number }[];
  requests: { method: string; path: string; status: number }[];
  warnings: number;
};

const STATUS_LINE = /\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b\s+(\S+)\s+(?:.*?\b)?([1-5]\d\d)\b/i;
const STATUS_ALT = /\b([45]\d\d)\b.*?\b(GET|POST|PUT|PATCH|DELETE)\b\s+(\S+)/i;
const FAILED_LOAD = /Failed to load resource: the server responded with a status of (\d{3})[^\n]*?(?:\(\)|)\s*(\S+)?/i;

const pathOf = (u: string) => {
  try { const x = new URL(u, "https://x.invalid"); return (x.host === "x.invalid" ? "" : x.host) + x.pathname; } catch { return u.slice(0, 120); }
};

/** Pulls error lines and failed requests (status 4xx/5xx) out of pasted console and network text. */
export function parseEvidence(consoleLog: string, networkLog: string): Evidence {
  const errors = new Map<string, number>();
  let warnings = 0;
  for (const raw of consoleLog.split("\n")) {
    const l = raw.trim();
    if (!l) continue;
    if (/^(warning|warn)\b|\[warn/i.test(l)) { warnings++; continue; }
    if (/\b(error|exception|uncaught|failed|refused|cors|typeerror|referenceerror|syntaxerror|unhandled|chunkloaderror)\b/i.test(l)) {
      const msg = l.replace(/^\s*(console\.)?error:?\s*/i, "").replace(/\s+at\s+.*$/, "").slice(0, 200);
      errors.set(msg, (errors.get(msg) ?? 0) + 1);
    }
  }
  const requests: Evidence["requests"] = [];
  for (const raw of `${networkLog}\n${consoleLog}`.split("\n")) {
    const l = raw.trim();
    let m = STATUS_LINE.exec(l);
    if (m && Number(m[3]) >= 400) { requests.push({ method: m[1]!.toUpperCase(), path: pathOf(m[2]!), status: Number(m[3]) }); continue; }
    m = STATUS_ALT.exec(l);
    if (m) { requests.push({ method: m[2]!.toUpperCase(), path: pathOf(m[3]!), status: Number(m[1]) }); continue; }
    m = FAILED_LOAD.exec(l);
    if (m) {
      // Chrome prints the address before or after the message ("https://x/a.js:1 Failed to load resource: … 404 (Not Found)").
      const url = /(https?:\/\/[^\s)]+|\/[\w./-]+)/.exec(l.replace(FAILED_LOAD, " ") + " " + (m[2] ?? ""))?.[1];
      requests.push({ method: "GET", path: url ? pathOf(url.replace(/:\d+$/, "")) : "(resource)", status: Number(m[1]) });
    }
  }
  const seen = new Set<string>();
  return {
    errors: [...errors].map(([message, count]) => ({ message, count })).slice(0, 20),
    requests: requests.filter((r) => { const k = `${r.method} ${r.path} ${r.status}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 20),
    warnings,
  };
}

// ---------- Classification ----------

const LABEL_RULES: [string, RegExp][] = [
  ["auth", /\b(log ?in|sign[- ]?in|log(ged)? (me )?out|password|session|401|403|unauthori[sz]ed|forbidden|2fa|sso)\b/i],
  ["payments", /\b(payment|checkout|card|invoice|billing|refund|stripe|paypal)\b/i],
  ["performance", /\b(slow|lag|freez|hang|timeout|timed out|takes (ages|forever|\d+ ?s)|spinner|loading forever|504)\b/i],
  ["mobile", /\b(iphone|ipad|android|mobile|phone|safari ios|small screen|tablet)\b/i],
  ["ui", /\b(button|layout|overlap|misaligned|cut off|dark mode|font|icon|modal|scroll|css|z-index|hidden behind)\b/i],
  ["api", /\b(api|endpoint|request|response|json|graphql|cors|fetch|xhr)\b/i],
  ["data", /\b(data loss|missing data|wrong (total|amount|number)|duplicate|not saved|didn'?t save|lost|corrupt)\b/i],
  ["upload", /\b(upload|attachment|file|image|photo|avatar)\b/i],
];

/** Severity and labels suggested from the words and the evidence, each with a reason. */
export function classify(text: string, ev: Evidence): { severity: Severity; why: string; labels: { label: string; why: string }[] } {
  const all = `${text}\n${ev.errors.map((e) => e.message).join("\n")}\n${ev.requests.map((r) => `${r.method} ${r.path} ${r.status}`).join("\n")}`;
  const server = ev.requests.find((r) => r.status >= 500);
  let severity: Severity = "major";
  let why = "Something does not work as it should, with no sign it blocks everyone.";
  if (/\b(data loss|lost (all|my)|security|leak|everyone|nobody can|whole (site|app)|outage|can'?t (pay|check ?out|log ?in))\b/i.test(text) || (server && /checkout|pay|login|auth/i.test(server.path))) {
    severity = "blocker"; why = server ? `A ${server.status} on ${server.path} stops a core action.` : "It stops a core action (log in, pay, or data) for people.";
  } else if (/\b(typo|spelling|cosmetic|misaligned|alignment|padding|colou?r|wording|tooltip)\b/i.test(text) && !ev.errors.length && !ev.requests.length) {
    severity = "trivial"; why = "It looks cosmetic and there are no errors in the evidence.";
  } else if (/\b(workaround|sometimes|occasionally|minor|small)\b/i.test(text) && !server) {
    severity = "minor"; why = "There is a workaround or it happens only sometimes.";
  } else if (server) {
    why = `The server answered ${server.status} for ${server.method} ${server.path}.`;
  }
  const labels = LABEL_RULES.flatMap(([label, re]) => { const m = re.exec(all); return m ? [{ label, why: `mentions “${m[0]}”` }] : []; }).slice(0, 4);
  return { severity, why, labels };
}

// ---------- Troubleshooting ----------

export type Hint = { title: string; detail: string };

/** Concrete things to check first, from the evidence (most specific first). */
export function troubleshoot(text: string, ev: Evidence): Hint[] {
  const hints: Hint[] = [];
  const errs = ev.errors.map((e) => e.message).join("\n");
  const add = (title: string, detail: string) => { if (!hints.some((h) => h.title === title)) hints.push({ title, detail }); };
  if (/cors|access-control-allow-origin/i.test(errs)) add("CORS blocked a request", "Check the API's Access-Control-Allow-Origin for this site's origin, and that preflight (OPTIONS) requests succeed.");
  if (/chunkloaderror|loading chunk|failed to fetch dynamically imported module/i.test(errs)) add("Old app files after a deploy", "The page asked for a script that no longer exists. A reload usually fixes it; consider reloading automatically when a chunk fails to load.");
  if (/cannot read propert(y|ies) of (undefined|null)|is not a function|undefined is not an object/i.test(errs)) add("Code used a value that was missing", "Find the first stack line in the app's own code; a response field or prop was probably empty. Compare with the failed requests below.");
  if (/mixed content/i.test(errs)) add("Mixed content", "An https page loaded something over http. Load it over https.");
  if (/content security policy|refused to (load|execute|connect)/i.test(errs)) add("Blocked by the Content Security Policy", "Add the blocked host to the right CSP directive, or stop loading it.");
  if (/quota|localstorage|indexeddb/i.test(errs)) add("Browser storage full or blocked", "Private mode or a full storage quota can stop saving. Catch the error and fall back.");
  for (const r of ev.requests) {
    if (r.status === 401 || r.status === 403) add(`${r.status} on ${r.path}`, "The session or permissions were rejected. Check if the session expired, cookies were sent, and the user's role allows it.");
    else if (r.status === 404) add(`404 on ${r.path}`, "The address is wrong or the item was deleted. Check routes and links that build this path.");
    else if (r.status === 413) add(`413 on ${r.path}`, "The upload is larger than the server allows. Show the limit before uploading.");
    else if (r.status === 422 || r.status === 400) add(`${r.status} on ${r.path}`, "The server refused the data sent. Compare the request body with what the API expects.");
    else if (r.status === 429) add(`429 on ${r.path}`, "Rate limited. Check retry and back-off, and whether a loop sends repeated requests.");
    else if (r.status >= 500) add(`${r.status} on ${r.path}`, "A server error. Look in the server logs at the time of the report for this path.");
  }
  if (!hints.length && /\b(slow|timeout|timed out|loading forever)\b/i.test(text)) add("Slow or stuck loading", "Record a performance profile or network timing; look for one slow request or a request that never finishes.");
  if (!hints.length && !ev.errors.length && !ev.requests.length) add("No technical evidence yet", "Ask for the console errors and failed network requests (DevTools → Console / Network) to narrow it down.");
  return hints.slice(0, 6);
}

// ---------- Developer handoff ----------

export type HandoffBug = {
  ref: string; title: string; severity: Severity; priority: string; status: string; labels: string[]; project: string;
  pageUrl: string; environment: string; description: string; steps: string; expected: string; actual: string;
  foundIn: string | null; regression: boolean; files: { name: string }[]; link: string;
};

const block = (s: string) => s.trim().split("\n").map((l) => l.trimEnd()).join("\n");

/** A Markdown summary a developer can paste into a ticket or PR: only facts from the report, missing parts said plainly. */
export function handoff(b: HandoffBug, ev: Evidence, hints: Hint[]) {
  const out: string[] = [
    `## ${b.ref}: ${b.title}`,
    "",
    `**Severity:** ${SEVERITY_LABEL[b.severity]} · **Priority:** ${b.priority} · **Status:** ${b.status}${b.labels.length ? ` · **Labels:** ${b.labels.join(", ")}` : ""}${b.regression ? " · **Regression**" : ""}`,
    `**Project:** ${b.project}${b.foundIn ? ` · **Found in:** ${b.foundIn}` : ""}`,
    `**Page:** ${b.pageUrl || "not given"}`,
    `**Environment:** ${b.environment || "not given"}`,
    `**Report:** ${b.link}`,
  ];
  if (b.description.trim()) out.push("", "### What happened", block(b.description));
  out.push("", "### Steps to reproduce", b.steps.trim() ? block(b.steps) : "_Not given yet._");
  out.push("", "### Expected", b.expected.trim() || "_Not given._", "", "### Actual", b.actual.trim() || "_Not given._");
  if (ev.errors.length || ev.requests.length) {
    out.push("", "### Evidence");
    for (const e of ev.errors.slice(0, 8)) out.push(`- Console: \`${e.message.replace(/`/g, "'")}\`${e.count > 1 ? ` ×${e.count}` : ""}`);
    for (const r of ev.requests.slice(0, 8)) out.push(`- Network: \`${r.method} ${r.path}\` → ${r.status}`);
  }
  if (hints.length) out.push("", "### Check first", ...hints.map((h) => `- **${h.title}:** ${h.detail}`));
  if (b.files.length) out.push("", `### Attachments`, ...b.files.map((f) => `- ${f.name}`));
  return out.join("\n") + "\n";
}

// ---------- Reproduction templates ----------

export type Template = { id: string; name: string; steps: string; expected: string; actual: string; environment: string };

export function validTemplate(t: { name: string; steps: string; expected: string; actual: string; environment: string }) {
  const name = t.name.trim().slice(0, 60);
  if (!name) return { error: "Give the template a name." };
  if (!t.steps.trim()) return { error: "A reproduction template needs steps." };
  return { name, steps: t.steps.trim().slice(0, 4000), expected: t.expected.trim().slice(0, 2000), actual: t.actual.trim().slice(0, 2000), environment: t.environment.trim().slice(0, 300) };
}
