// HelpDesk G6: stored categories + category/tag filters, editable reply-time targets, ticket templates, auto-assign rules.
// Usage: node tests/e2e-g6.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9802";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "helpdesk-g6-fail.png"), fullPage: true }).catch(() => {}); }
};
const settings = () => page.goto(`${base}/app/settings`, { waitUntil: "networkidle" });

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id, m.user_id from core_workspaces w join core_members m on m.workspace_id = w.id and m.role = 'owner'
  where w.app = 'helpdesk' and w.is_demo order by w.created_at desc limit 1`;

await step("categories: every ticket has one; category and tag chips filter the inbox", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  const [{ n }] = await db`select count(*)::int n from hd_tickets where workspace_id = ${ws.id} and category is null`;
  if (n) throw new Error(`${n} tickets without a category`);
  const cats = page.getByRole("navigation", { name: "Filter by category" });
  const chip = cats.getByRole("link").nth(1);
  const count = Number((await chip.innerText()).match(/(\d+)$/)[1]);
  await chip.click();
  await page.waitForURL(/category=/);
  const cat = new URL(page.url()).searchParams.get("category");
  const rows = await page.locator(".t-row").count();
  const [{ open }] = await db`select count(*)::int open from hd_tickets where workspace_id = ${ws.id} and category = ${cat} and status = 'open'`;
  if (rows !== open || count < open) throw new Error(`chip ${count}, open in DB ${open}, rows ${rows}`);
  await page.goto(`${base}/app?view=all`, { waitUntil: "networkidle" });
  const tags = page.getByRole("navigation", { name: "Filter by tag" });
  await tags.getByRole("link").first().click();
  await page.waitForURL(/tag=/);
  const tag = new URL(page.url()).searchParams.get("tag");
  const nums = await page.locator(".t-row .mono").evaluateAll((els) => els.map((e) => Number(e.textContent.replace("#", ""))));
  if (!nums.length) throw new Error("no rows for the tag");
  const bad = await db`select number from hd_tickets where workspace_id = ${ws.id} and number = any(${nums}) and not (${tag} = any(tags))`;
  if (bad.length) throw new Error(`rows without #${tag}: ${bad.map((b) => b.number)}`);
});

await step("reply-time targets: out-of-order refused and kept on screen; valid targets saved and used", async () => {
  await settings();
  const f = page.getByRole("form", { name: "Reply-time targets" });
  await f.getByLabel("Urgent target in hours").fill("8");
  await f.getByLabel("High target in hours").fill("2");
  await f.getByRole("button", { name: "Save targets" }).click();
  await f.getByRole("alert").getByText("must not get longer").waitFor();
  if ((await f.getByLabel("Urgent target in hours").inputValue()) !== "8") throw new Error("typed value lost after the error");
  await f.getByLabel("Urgent target in hours").fill("1");
  await f.getByLabel("Normal target in hours").fill("2");
  await f.getByLabel("Low target in hours").fill("3");
  await f.getByRole("button", { name: "Save targets" }).click();
  await f.getByRole("status").getByText("Targets saved.").waitFor();
  const [r] = await db`select sla_urgent, sla_high, sla_normal, sla_low from hd_settings where workspace_id = ${ws.id}`;
  if ([r.sla_urgent, r.sla_high, r.sla_normal, r.sla_low].join() !== "1,2,2,3") throw new Error(`stored ${JSON.stringify(r)}`);
  // A normal ticket with no reply, 150 minutes old: overdue under the new 2-hour target (would have 21h left under the default 24).
  const [t] = await db`select number from hd_tickets where workspace_id = ${ws.id} and priority = 'normal' and status = 'open' and first_response_at is null limit 1`;
  if (!t) throw new Error("no unanswered normal ticket in the demo");
  await db`update hd_tickets set created_at = now() - interval '150 minutes' where workspace_id = ${ws.id} and number = ${t.number}`;
  await page.goto(`${base}/app/t/${t.number}`, { waitUntil: "networkidle" });
  await page.locator(".badge", { hasText: /\b3\dm overdue/ }).first().waitFor(); // 150 min old vs a 2-hour target (30–39 as the clock runs)
});

await step("auto-assign: a billing rule assigns a new unassigned billing ticket, with a note and a notification", async () => {
  await settings();
  const sel = page.getByLabel("Assign Billing tickets to");
  const opts = await sel.locator("option").evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
  const [id, name] = opts.find(([v]) => v && v !== ws.user_id) ?? opts.find(([v]) => v);
  await sel.selectOption(id);
  let rule;
  for (let i = 0; i < 40 && rule?.assignee_id !== id; i++) { await page.waitForTimeout(250); [rule] = await db`select assignee_id from hd_assign_rules where workspace_id = ${ws.id} and category = 'billing'`; }
  if (rule?.assignee_id !== id) throw new Error("rule not stored");
  await page.goto(`${base}/app/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Customer name").fill("Ola Nordmann");
  await page.getByLabel("Customer email").fill("ola@example.com");
  await page.getByLabel("Subject").fill("Charged twice this month");
  await page.getByLabel("What did the customer say?").fill("My card was charged twice for the invoice. Please refund the extra payment.");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  const num = Number(page.url().split("/app/t/")[1]);
  const [t] = await db`select category, assignee_id from hd_tickets where workspace_id = ${ws.id} and number = ${num}`;
  if (t.category !== "billing" || t.assignee_id !== id) throw new Error(`ticket ${JSON.stringify(t)}`);
  await page.locator(".event", { hasText: `assigned it to ${name} (rule for Billing)` }).waitFor();
  const [nt] = await db`select count(*)::int n from hd_notifications where workspace_id = ${ws.id} and user_id = ${id} and ticket_number = ${num} and kind = 'assigned'`;
  if (nt.n !== 1) throw new Error("assignee not notified");
});

await step("ticket page: changing the category is saved and logged", async () => {
  await page.getByLabel("Category", { exact: true }).selectOption("account");
  await page.locator(".event", { hasText: "changed category to" }).waitFor();
  const num = Number(page.url().split("/app/t/")[1]);
  const [t] = await db`select category from hd_tickets where workspace_id = ${ws.id} and number = ${num}`;
  if (t.category !== "account") throw new Error(`category ${t.category}`);
});

await step("templates: add one in Settings, use it on New ticket (subject, message, priority, category)", async () => {
  await settings();
  const f = page.getByRole("form", { name: "New template" });
  await f.getByLabel("Template name").fill("Password reset");
  await f.getByLabel("Subject").fill("Cannot sign in after password reset");
  await f.getByLabel("Message").fill("Customer reset their password but the new one is not accepted.");
  await f.getByLabel("Template priority").selectOption("high");
  await f.getByLabel("Template category").selectOption("account");
  await f.getByRole("button", { name: "Add template" }).click();
  await page.getByRole("status").getByText("Template “Password reset” saved.").waitFor();
  await page.getByRole("list", { name: "Templates" }).getByText("Password reset", { exact: true }).waitFor();
  if ((await f.getByLabel("Template name").inputValue()) !== "") throw new Error("form not cleared after saving");
  await page.goto(`${base}/app/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Start from a template").selectOption({ label: "Password reset" });
  if ((await page.getByLabel("Subject").inputValue()) !== "Cannot sign in after password reset") throw new Error("subject not filled");
  await page.getByLabel("Customer name").fill("Kim Lee");
  await page.getByLabel("Customer email").fill("kim@example.com");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  const num = Number(page.url().split("/app/t/")[1]);
  const [t] = await db`select priority, category from hd_tickets where workspace_id = ${ws.id} and number = ${num}`;
  if (t.priority !== "high" || t.category !== "account") throw new Error(`ticket ${JSON.stringify(t)}`);
});

await step("phone: settings and inbox have no sideways scroll", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await page.context().storageState() })).newPage();
  for (const u of ["/app", "/app/settings"]) {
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
