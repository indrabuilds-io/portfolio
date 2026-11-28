// FormForge G14b: routing rules on new answers, the response status pipeline with approvals, tags on single responses.
// Usage: node tests/e2e-g14b.mjs [baseUrl]   (dev server running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9810";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
};
watch(page);
let failed = 0;
let shotPage = page;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await shotPage.screenshot({ path: path.join(os.tmpdir(), "formforge-g14b-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base);
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'formforge' and w.is_demo order by w.created_at desc limit 1`;
const [me] = await db`select m.user_id from core_members m where m.workspace_id = ${ws.id} limit 1`;
const [fb] = await db`select id, token from ff_forms where workspace_id = ${ws.id} and title = 'Customer feedback'`;
const [job] = await db`select id from ff_forms where workspace_id = ${ws.id} and title = 'Product day sign-up'`; // the seeded approval queue
const sub = async (formId, number) => (await db`select * from ff_submissions where form_id = ${formId} and number = ${number}`)[0];

await step("answers: status chips with counts, tag filter, and the new columns", async () => {
  await page.goto(`${base}/app/f/${job.id}?tab=answers`, { waitUntil: "networkidle" });
  const chips = page.getByRole("navigation", { name: "Filter by status" });
  await chips.getByRole("link", { name: "Needs approval (2)" }).click();
  await page.waitForURL(/status=in_review/);
  must((await page.locator("table.answers tbody tr").count()) === 2, "two waiting for approval");
  await page.goto(`${base}/app/f/${fb.id}?tab=answers`, { waitUntil: "networkidle" });
  const [{ n }] = await db`select count(*)::int as n from ff_submissions where form_id = ${fb.id} and 'unhappy' = any(tags)`;
  await page.getByRole("navigation", { name: "Filter by tag" }).getByRole("link", { name: `#unhappy ${n}` }).click();
  await page.waitForURL(/tag=unhappy/);
  must((await page.locator("table.answers tbody tr").count()) === n, `rows = ${n}`);
});

await step("a routing rule added on Share applies to the next answer (tag + assign + approval) and is in its history", async () => {
  await page.goto(`${base}/app/f/${fb.id}?tab=share`, { waitUntil: "networkidle" });
  const box = page.getByRole("region", { name: "Routing rules" });
  await box.getByText(/When “How happy are you with us overall\?” is at most 2: assign to Alex Morgan, tag “unhappy”/).waitFor();
  await box.getByLabel("Rule question").selectOption({ label: "Would you recommend us to a friend?" });
  await box.getByLabel("Rule condition").selectOption("is");
  await box.getByLabel("Rule value").selectOption("No");
  await box.getByLabel("Rule tag").fill("Detractor");
  await box.getByLabel("Rule asks for approval").check();
  await box.getByRole("button", { name: "Add rule" }).click();
  await box.getByText("Rule added. It applies to new answers.").waitFor();
  await box.getByText(/is No: tag “detractor”, ask for approval/).waitFor();
  // A customer answers on the public link.
  const pub = await (await browser.newContext()).newPage();
  watch(pub);
  shotPage = pub;
  await pub.goto(`${base}/f/${fb.token}`, { waitUntil: "networkidle" });
  // One page: 1 star (matches the seeded "unhappy" rule), a usage choice, and "No" (matches the new rule).
  await pub.getByLabel("1 star", { exact: true }).check({ force: true });
  await pub.getByRole("radio", { name: "Online shop" }).check({ force: true });
  await pub.getByRole("radio", { name: "No", exact: true }).check({ force: true });
  await pub.getByRole("button", { name: /^Send/ }).click();
  await pub.getByText("Thank you! Your feedback helps us").waitFor();
  await pub.context().close();
  shotPage = page;
  const [last] = await db`select * from ff_submissions where form_id = ${fb.id} order by number desc limit 1`;
  must(last.status === "in_review" && last.assignee_id === me.user_id && ["unhappy", "detractor"].every((t) => last.tags.includes(t)), JSON.stringify({ s: last.status, t: last.tags }));
  await page.goto(`${base}/app/f/${fb.id}/r/${last.number}`, { waitUntil: "networkidle" });
  await page.getByRole("region", { name: "Response history" }).getByText(/2 rules matched · tags: unhappy, detractor · assigned to Alex Morgan · needs approval/).waitFor();
});

await step("approve and reject: a reason is required to reject; every step is in the history", async () => {
  const [a, b] = await db`select number from ff_submissions where form_id = ${job.id} and status = 'in_review' order by number`;
  await page.goto(`${base}/app/f/${job.id}/r/${a.number}`, { waitUntil: "networkidle" });
  const decide = page.getByRole("region", { name: "Decision" });
  await decide.getByRole("button", { name: "Reject" }).click();
  await decide.getByRole("alert").filter({ hasText: "short reason for rejecting" }).waitFor();
  await decide.getByLabel("Decision note").fill("No seats left");
  await decide.getByRole("button", { name: "Reject" }).click();
  await poll(() => sub(job.id, a.number), (r) => r.status === "rejected", "rejected");
  await page.getByRole("region", { name: "Response history" }).getByText("Needs approval → Rejected: No seats left").waitFor();
  await page.goto(`${base}/app/f/${job.id}/r/${b.number}`, { waitUntil: "networkidle" });
  await page.getByRole("region", { name: "Decision" }).getByRole("button", { name: "Approve" }).click();
  await poll(() => sub(job.id, b.number), (r) => r.status === "approved", "approved");
  await page.getByRole("region", { name: "Decision" }).getByRole("button", { name: "Mark done" }).click();
  await poll(() => sub(job.id, b.number), (r) => r.status === "done", "done");
});

await step("tags and assignment on a single response", async () => {
  const [r] = await db`select number from ff_submissions where form_id = ${job.id} and status = 'new' order by number limit 1`;
  await page.goto(`${base}/app/f/${job.id}/r/${r.number}`, { waitUntil: "networkidle" });
  await page.getByLabel("Response tags", { exact: true }).fill("Call Back, remote, call back");
  await page.getByRole("button", { name: "Save tags" }).click();
  await page.getByText("Tags saved").waitFor();
  must((await sub(job.id, r.number)).tags.join() === "call-back,remote", "tags cleaned");
  await page.getByLabel("Assigned to").selectOption({ label: "Alex Morgan" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await page.getByText("Assigned", { exact: true }).waitFor();
  await page.getByRole("region", { name: "Response history" }).getByText("added call-back, remote").waitFor();
  await page.getByRole("region", { name: "Response history" }).getByText("assigned to Alex Morgan").waitFor();
});

await step("only the assigned approver, an owner or an admin can decide", async () => {
  const [r] = await db`select id, number from ff_submissions where form_id = ${job.id} and status = 'new' order by number desc limit 1`;
  await db`update ff_submissions set status = 'in_review', assignee_id = ${me.user_id} where id = ${r.id}`;
  // A real second person: signs up, then joins this workspace as a member (not assigned, not an owner/admin).
  const mctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const m = await mctx.newPage();
  watch(m);
  shotPage = m;
  const email = `g14b-member-${Date.now()}@example.com`;
  await m.goto(`${base}/signup`, { waitUntil: "networkidle" });
  await m.getByLabel("Your name").fill("Sam Member");
  await m.getByLabel("Email").fill(email);
  await m.getByLabel("Password").fill("correct-horse-42");
  await m.getByRole("button", { name: "Create account" }).click();
  await m.waitForURL(/\/app/);
  const [u] = await db`select id from core_users where email = ${email} and app = 'formforge'`;
  await db`insert into core_members (workspace_id, user_id, role) values (${ws.id}, ${u.id}, 'member')`;
  await db`update core_sessions set workspace_id = ${ws.id} where user_id = ${u.id}`;
  await m.goto(`${base}/app/f/${job.id}/r/${r.number}`, { waitUntil: "networkidle" });
  await m.getByText("Waiting for Alex Morgan to approve or reject.").waitFor();
  must((await m.getByRole("button", { name: "Approve" }).count()) === 0, "no approve button for a member who is not assigned");
  await mctx.close();
  shotPage = page;
  // Positive control: the assigned approver does see the buttons.
  await page.goto(`${base}/app/f/${job.id}/r/${r.number}`, { waitUntil: "networkidle" });
  await page.getByRole("region", { name: "Decision" }).getByRole("button", { name: "Approve" }).waitFor();
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
