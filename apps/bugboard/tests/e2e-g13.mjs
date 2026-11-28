// BugBoard G13: page URL, console/network evidence (secrets removed), reproduction templates, developer handoff,
// suggested severity/labels (applied by a person) and troubleshooting hints.
// Usage: node tests/e2e-g13.mjs [baseUrl]   (dev server running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9809";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "bugboard-g13-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base);
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'bugboard' and w.is_demo order by w.created_at desc limit 1`;
const refOf = async (title) => { const [b] = await db`select p.key, b.number from bb_bugs b join bb_projects p on p.id = b.project_id where b.workspace_id = ${ws.id} and b.title = ${title}`; return `${b.key}-${b.number}`; };

await step("bug page: page URL, parsed evidence and concrete checks for the demo login bug", async () => {
  await page.goto(`${base}/app/b/${await refOf("Login sends me back to the login screen")}`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "https://app.example.com/login?next=%2Fsettings" }).waitFor();
  const ev = page.getByRole("region", { name: "Console and network evidence" });
  await ev.getByText(/1 error, 1 failed request, 1 warnings skipped/).waitFor();
  await ev.getByText("GET api.example.com/v1/session").waitFor();
  await page.getByRole("region", { name: "Check first" }).getByText("401 on api.example.com/v1/session.").waitFor();
});

await step("developer handoff: Markdown with facts, evidence and checks; copy puts it on the clipboard", async () => {
  const box = page.getByRole("region", { name: "Developer handoff" });
  const md = await box.getByLabel("Developer handoff").inputValue();
  must(/^## MOB-\d+: Login sends me back to the login screen/.test(md), md.slice(0, 80));
  for (const want of ["**Page:** https://app.example.com/login?next=%2Fsettings", "- Network: `GET api.example.com/v1/session` → 401", "### Check first", "**Regression**"]) must(md.includes(want), `missing ${want}`);
  await box.getByRole("button", { name: "Copy for a developer" }).click();
  await box.getByRole("button", { name: "Copied" }).waitFor();
  // Windows turns line breaks into CRLF on the clipboard; the text is otherwise the same.
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  must(clip.replaceAll("\r\n", "\n") === md, "clipboard has the handoff");
});

await step("new bug from a template, with page URL and pasted logs: secrets are removed before saving", async () => {
  await page.goto(`${base}/app/new`, { waitUntil: "networkidle" });
  const web = (await db`select id from bb_projects where workspace_id = ${ws.id} and key = 'WEB'`)[0].id;
  await page.getByLabel("Project").selectOption(web);
  await page.getByLabel("Reproduction template").selectOption({ label: "Checkout problem" });
  must((await page.getByLabel("Steps to reproduce").inputValue()).startsWith("1. Add any product to the cart"), "steps from template");
  await page.getByLabel("Title", { exact: true }).fill("Pay button spins forever");
  await page.getByLabel("Page URL").fill("https://shop.example/checkout?session=abc123#pay");
  await page.getByText("Console and network details (optional)").click();
  await page.getByLabel("Console errors").fill("Uncaught TypeError: Cannot read properties of undefined (reading 'total')\nAuthorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl");
  await page.getByLabel("Failed network requests").fill("POST https://shop.example/api/checkout 500\ncookie: sid=s3cr3t");
  await page.getByRole("button", { name: "Report bug" }).click();
  await page.waitForURL(/\/app\/b\/WEB-\d+$/);
  const [b] = await db`select page_url, console_log, network_log from bb_bugs where workspace_id = ${ws.id} and title = 'Pay button spins forever'`;
  must(b.page_url === "https://shop.example/checkout?session=REDACTED", b.page_url);
  must(!/eyJhbGci|s3cr3t/.test(b.console_log + b.network_log), "secrets removed");
  must(b.console_log.includes("Cannot read properties of undefined"), "error kept");
});

await step("suggested classification: blocker + labels with reasons, applied only on click", async () => {
  const card = page.getByRole("region", { name: "Suggested classification" });
  await card.getByText(/Severity Blocker/).waitFor();
  await card.getByText(/payments: mentions/).waitFor();
  const before = (await db`select severity from bb_bugs where workspace_id = ${ws.id} and title = 'Pay button spins forever'`)[0].severity;
  must(before === "major", "not changed until applied");
  await card.getByRole("button", { name: "Apply suggestion" }).click();
  const after = await poll(() => db`select severity, labels from bb_bugs where workspace_id = ${ws.id} and title = 'Pay button spins forever'`.then((r) => r[0]), (r) => r.severity === "blocker", "severity applied");
  must(after.labels.includes("payments") && after.labels.includes("api"), `labels ${after.labels}`);
  const [{ n }] = await db`select count(*)::int as n from bb_events e join bb_bugs b on b.id = e.bug_id where b.title = 'Pay button spins forever' and b.workspace_id = ${ws.id} and e.kind in ('severity','labels')`;
  must(n >= 1, "change recorded in history");
});

await step("public form: page URL, template and technical details reach the team", async () => {
  const [p] = await db`select report_token from bb_projects where workspace_id = ${ws.id} and key = 'MOB'`;
  const pub = await (await browser.newContext()).newPage();
  await pub.goto(`${base}/report/${p.report_token}`, { waitUntil: "networkidle" });
  await pub.getByLabel("Your name").fill("Sam Tester");
  await pub.getByLabel("Short summary").fill("Cannot sign in on my phone");
  await pub.getByLabel("Page URL").fill("app.example.com/login");
  await pub.getByLabel("Reproduction template").selectOption({ label: "Sign-in problem" });
  await pub.getByLabel("What happened instead").fill("Back on the sign-in page");
  await pub.getByText("Console and network details (optional)").click();
  await pub.getByLabel("Failed network requests").fill("GET /v1/session 401");
  await pub.getByRole("button", { name: "Send report" }).click();
  await pub.getByText("Report sent").waitFor();
  const [b] = await db`select page_url, steps, actual, network_log, from_form from bb_bugs where workspace_id = ${ws.id} and title = 'Cannot sign in on my phone'`;
  must(b.from_form && b.page_url === "https://app.example.com/login" && b.steps.startsWith("1. Sign out") && b.actual === "Back on the sign-in page" && b.network_log === "GET /v1/session 401", JSON.stringify(b));
  await pub.context().close();
});

await step("templates: add one on Projects, then it is offered on the new-bug form", async () => {
  await page.goto(`${base}/app/projects`, { waitUntil: "networkidle" });
  const box = page.getByRole("region", { name: "Reproduction templates" });
  await box.getByLabel("Template name").fill("Upload problem");
  await box.getByLabel("Steps").fill("1. Open your profile\n2. Choose a photo over 5 MB");
  await box.getByRole("button", { name: "Save template" }).click();
  await box.getByText("Template saved").waitFor();
  await box.getByText("Upload problem", { exact: true }).waitFor();
  await page.goto(`${base}/app/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Reproduction template").locator("option", { hasText: "Upload problem" }).waitFor({ state: "attached" });
  await page.goto(`${base}/app/projects`, { waitUntil: "networkidle" });
  await box.getByRole("button", { name: "Delete template Upload problem" }).click();
  await poll(() => db`select count(*)::int as n from bb_templates where workspace_id = ${ws.id} and name = 'Upload problem'`.then((r) => r[0].n), (n) => n === 0, "deleted");
});

await step("a bad page address is refused", async () => {
  await page.goto(`${base}/app/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Title", { exact: true }).fill("Bad link test");
  await page.getByLabel("What went wrong?").fill("x");
  await page.getByLabel("Page URL").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Report bug" }).click();
  await page.getByRole("alert").filter({ hasText: "must start with http" }).waitFor();
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
