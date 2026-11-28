// OutreachOS G15: filters + freshness, posting dates, company records, daily application limit, response rates
// (G15a) and resume drafts, reply drafts, interview rounds, timed mock practice, offer time-zone overlap (G15b).
// Usage: node tests/e2e-g15.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9811";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "outreachos-g15-fail.png"), fullPage: true }).catch(() => {}); }
};
const poll = async (q, ok, what) => { for (let i = 0; i < 40; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };
const titles = () => page.locator(".job-title").allInnerTexts();

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select id from core_workspaces where app = 'outreachos' and is_demo order by created_at desc limit 1`;

await step("filters: years asked, role words, posted within, hide stale — each matches the database", async () => {
  await page.goto(`${base}/app?years=3`, { waitUntil: "networkidle" });
  const shown = await titles();
  const tooMany = await db`select title from oo_jobs where workspace_id = ${ws.id} and min_years > 3`;
  if (shown.some((t) => tooMany.some((x) => x.title === t))) throw new Error("a job asking for more than 3 years is shown");
  await page.locator("summary", { hasText: "More filters (1)" }).waitFor();
  // Freshness: one job posted 45 days ago becomes stale; "hide stale" removes it.
  const [old] = await db`update oo_jobs set posted_on = current_date - 45 where id = (select id from oo_jobs where workspace_id = ${ws.id} order by created_at limit 1) returning title`;
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  await page.locator(".job-row", { hasText: old.title }).getByText("Stale · 45d").waitFor();
  await page.goto(`${base}/app?fresh=1`, { waitUntil: "networkidle" });
  if ((await titles()).includes(old.title)) throw new Error("stale job not hidden");
  await page.goto(`${base}/app?within=7`, { waitUntil: "networkidle" });
  if ((await titles()).includes(old.title)) throw new Error("45-day-old job shown under 'posted within 7 days'");
  const [{ role }] = await db`select split_part(lower(title), ' ', 1) as role from oo_jobs where workspace_id = ${ws.id} limit 1`;
  await page.goto(`${base}/app?role=${encodeURIComponent(role)}`, { waitUntil: "networkidle" });
  const r = await titles();
  if (!r.length || r.some((t) => !t.toLowerCase().includes(role))) throw new Error(`role filter: ${r.join(" | ")}`);
});

let newJobId = "";
await step("posting date: read from a pasted post; corrected by hand; future dates refused", async () => {
  await page.goto(`${base}/app/jobs/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Paste the job posting").fill("Platform Engineer at Kestrel Labs\nLocation: Remote (worldwide)\nPosted 2 days ago\n\nWe need 2+ years with TypeScript and PostgreSQL.");
  await page.getByRole("button", { name: "Save job" }).click();
  await page.waitForURL(/\/app\/jobs\/[0-9a-f-]{36}/);
  newJobId = page.url().split("/app/jobs/")[1].split("?")[0];
  await page.locator("p.faint", { hasText: "· posted 2 days ago" }).waitFor();
  const f = page.getByRole("form", { name: "Posting date" });
  await f.getByLabel("Posted on").fill("2099-01-01");
  await f.getByRole("button", { name: "Save date" }).click();
  await f.getByRole("alert").getByText("not in the future").waitFor();
  await f.getByLabel("Posted on").fill(new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10));
  await f.getByRole("button", { name: "Save date" }).click();
  await page.locator("p.faint", { hasText: "· posted 5 days ago" }).waitFor();
});

await step("companies: one record per company; 'verified' needs a note", async () => {
  await page.goto(`${base}/app/companies`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Kestrel Labs" }).click();
  await page.waitForURL(/\/app\/companies\//);
  const f = page.getByRole("form", { name: "Company details" });
  await f.getByLabel("Website").fill("https://kestrel.example.com");
  await f.getByLabel("I checked this company is real").check();
  await f.getByRole("button", { name: "Save company" }).click();
  await f.getByRole("alert").getByText("Say how you checked it").waitFor();
  await f.getByLabel("How you checked").fill("Company registry and the recruiter's LinkedIn page");
  await f.getByRole("button", { name: "Save company" }).click();
  await f.getByRole("status").getByText("Saved.").waitFor();
  await page.goto(`${base}/app/companies`, { waitUntil: "networkidle" });
  await page.getByRole("row", { name: /Kestrel Labs/ }).getByText("Verified").waitFor();
  const [{ n }] = await db`select count(*)::int n from oo_companies where workspace_id = ${ws.id} and lower(name) = 'kestrel labs'`;
  if (n !== 1) throw new Error(`${n} records for one company`);
});

await step("daily limit: with a limit of 1, the second 'applied' today is refused with the reason", async () => {
  await page.goto(`${base}/app/profile`, { waitUntil: "networkidle" });
  const lf = page.getByRole("form", { name: "Daily application limit" });
  await lf.getByLabel("Applications per day").fill("1");
  await lf.getByRole("button", { name: "Save limit" }).click();
  await lf.getByRole("status").waitFor();
  await db`delete from oo_stage_history where workspace_id = ${ws.id} and to_stage = 'applied' and at >= date_trunc('day', now())`; // a clean day
  const jobs = await db`select id from oo_jobs where workspace_id = ${ws.id} and status = 'saved' order by created_at limit 2`;
  for (const [i, j] of jobs.entries()) {
    await page.goto(`${base}/app/jobs/${j.id}`, { waitUntil: "networkidle" });
    const mf = page.getByRole("form", { name: "Move this application" });
    await mf.getByLabel("Stage", { exact: true }).selectOption("applied");
    await mf.getByRole("button", { name: "Move" }).click();
    if (i === 0) await poll(async () => (await db`select status from oo_jobs where id = ${j.id}`)[0].status, (s) => s === "applied", "first move refused");
    else {
      await page.getByText(/your daily limit/).waitFor();
      const [{ status }] = await db`select status from oo_jobs where id = ${j.id}`;
      if (status === "applied") throw new Error("second move went through");
    }
  }
});

await step("pipeline: response rates by source and work type", async () => {
  await page.goto(`${base}/app/pipeline`, { waitUntil: "networkidle" });
  const card = page.getByRole("region", { name: "Response rates" });
  await card.getByRole("table", { name: "Response rate by source" }).waitFor();
  await card.getByRole("table", { name: "Response rate by work type" }).waitFor();
  await card.getByText(/today \d+ of 1 applied/).waitFor();
});

// ---------- G15b ----------
const jobUrl = (tab) => `${base}/app/jobs/${newJobId}?tab=${tab}`;

await step("resume draft: tailored from your own facts, stored as not approved (you approve it yourself)", async () => {
  await page.goto(jobUrl("apply"), { waitUntil: "networkidle" });
  const block = page.locator(".draft-block", { hasText: "Resume summary for this job" });
  await block.getByRole("button", { name: "Write draft" }).click();
  const text = block.getByRole("textbox", { name: "Resume summary for this job text" });
  await text.waitFor();
  const body = await text.inputValue();
  if (!body.includes("SKILLS (most relevant to this role first)")) throw new Error(`resume: ${body.slice(0, 120)}`);
  const [d] = await db`select kind, approved_at from oo_drafts where job_id = ${newJobId} and kind = 'resume'`;
  if (!d || d.approved_at) throw new Error("resume draft not stored, or approved without you");
});

await step("reply draft: answers their latest message; approval refused until [placeholders] are filled", async () => {
  await page.goto(jobUrl("replies"), { waitUntil: "networkidle" });
  await page.getByRole("form", { name: "Paste a reply" }).getByLabel("Reply text").fill("Thanks for applying! Could we schedule an interview next week?");
  await page.getByRole("button", { name: "Sort this reply" }).click();
  await page.getByRole("button", { name: "Write a reply" }).click();
  await page.getByRole("group", { name: "Reply" }).waitFor();
  const editor = page.getByRole("group", { name: "Reply" });
  const area = editor.getByRole("textbox");
  if (!(await area.inputValue()).includes("[day and time 1]")) throw new Error("no time placeholders in the interview reply");
  await editor.getByRole("button", { name: "Approve" }).click();
  await editor.getByText("Fill in [day and time 1] first.").waitFor();
  await area.fill((await area.inputValue()).replace("[day and time 1]", "Tuesday 2pm IST").replace("[day and time 2]", "Wednesday 11am IST").replace("[day and time 3]", "Thursday 4pm IST"));
  await editor.getByRole("button", { name: "Save changes" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("group", { name: "Reply" }).getByRole("button", { name: "Approve" }).click();
  await page.getByRole("group", { name: "Reply" }).getByText("Approved by you").waitFor();
});

await step("interview rounds: add one, set its outcome", async () => {
  await page.goto(jobUrl("prep"), { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "Add a round" });
  await f.getByLabel("Round name").fill("Technical with the team lead");
  await f.getByLabel("Round type").selectOption("technical");
  await f.getByLabel("Round date").fill("2026-12-02");
  await f.getByRole("button", { name: "Add round" }).click();
  const list = page.getByRole("list", { name: "Rounds" });
  await list.getByText("Technical with the team lead").waitFor();
  const li = list.locator("li", { hasText: "Technical with the team lead" });
  await li.getByLabel("Outcome of Technical with the team lead").selectOption("passed");
  await li.getByRole("button", { name: "Save" }).click();
  await poll(async () => (await db`select outcome from oo_rounds where job_id = ${newJobId}`)[0]?.outcome, (o) => o === "passed", "outcome not saved");
});

await step("timed practice: start, stop, note what to improve, saved to the log", async () => {
  const p = page.getByRole("group", { name: "Timed practice" });
  await p.getByRole("button", { name: "Start" }).click();
  await page.waitForTimeout(1300);
  await p.getByRole("button", { name: "Stop" }).click();
  await p.getByText(/^Within the limit/).waitFor();
  await p.getByLabel("Practice notes").fill("Lead with the result, then one example.");
  await p.getByRole("button", { name: "Save this try" }).click();
  await p.getByText("Saved to your practice log.").waitFor();
  const [r] = await db`select seconds, limit_seconds, notes from oo_practice where job_id = ${newJobId}`;
  if (!r || r.seconds < 1 || r.limit_seconds !== 120 || !r.notes.startsWith("Lead with")) throw new Error(`practice: ${JSON.stringify(r)}`);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("table", { name: "Practice log" }).getByText("Lead with the result, then one example.").waitFor();
});

await step("offer: working hours with a time zone show how they fit your day", async () => {
  await page.goto(jobUrl("offer"), { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "Offer details" });
  await f.getByLabel("Pay").fill("4500");
  await f.getByLabel("Working hours / overlap").fill("9am–5pm EST");
  await f.getByRole("button", { name: "Save offer" }).click();
  const o = page.getByLabel("Time-zone overlap");
  await o.getByText("19:30–03:30 IST").waitFor(); // 9am–5pm EST is 19:30–03:30 in India
  await o.getByText("Hard to sustain").or(o.getByText("Workable")).waitFor();
});

await step("phone: jobs, companies and pipeline have no sideways scroll", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
  for (const u of ["/app", "/app/companies", "/app/pipeline"]) {
    await m.goto(`${base}${u}`, { waitUntil: "networkidle" });
    if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`sideways scroll on ${u}`);
  }
  await m.context().close();
});

await step("no browser errors", async () => {
  if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
});
await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
