// TeamBoard G7: goals, cycles (sprints), automation rules, role dashboards with rebalance suggestions and team analytics.
// Usage: node tests/e2e-g7.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9803";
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
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "teamboard-g7-fail.png"), fullPage: true }).catch(() => {}); }
};
const poll = async (q, ok, what) => { for (let i = 0; i < 40; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id, m.user_id from core_workspaces w join core_members m on m.workspace_id = w.id and m.role = 'owner'
  where w.app = 'teamboard' and w.is_demo order by w.created_at desc limit 1`;
const [site] = await db`select id from tb_projects where workspace_id = ${ws.id} and name = 'Website relaunch'`;
const board = `${base}/app/p/${site.id}`;
const plan = () => page.getByRole("region", { name: "Goals and cycles" });
/** Open the goals-and-cycles panel only if it is closed (it keeps its state across client navigation). */
const openManage = async () => { const d = plan().locator("details.g7-manage"); if (!(await d.evaluate((x) => x.open))) await d.locator("summary").first().click(); };

await step("goals and cycles: the demo goal shows its progress; the cycle chip filters the board", async () => {
  await page.goto(board, { waitUntil: "networkidle" });
  const [g] = await db`select count(*)::int total, count(*) filter (where c.is_done)::int done from tb_tasks t join tb_columns c on c.id = t.column_id
    join tb_goals g on g.id = t.goal_id where g.workspace_id = ${ws.id}`;
  const pill = plan().locator(".g7-pill", { hasText: "Launch the new website" });
  if (!/ · \d+%$/.test((await pill.innerText()).trim())) throw new Error(`goal pill: ${await pill.innerText()}`);
  await openManage();
  await plan().getByText("Launch the new website", { exact: true }).waitFor();
  await plan().getByText(new RegExp(`^${g.done}/${g.total} done`)).waitFor();
  await plan().getByRole("navigation", { name: "Filter by cycle" }).getByRole("link", { name: /^Sprint 12/ }).click();
  await page.waitForURL(/cycle=/);
  const [{ n }] = await db`select count(*)::int n from tb_tasks t join tb_cycles y on y.id = t.cycle_id where y.workspace_id = ${ws.id} and y.name = 'Sprint 12'`;
  // The address changes before the filtered board renders: wait for the count.
  await poll(() => page.locator("[data-task]").count(), (c) => c === n, `board does not show the cycle's ${n} cards`);
  await openManage();
  await plan().getByText(/% of the work done, \d+% of the time gone/).waitFor();
});

await step("goal and cycle forms: bad cycle dates refused (typed values kept); good ones saved", async () => {
  await page.goto(board, { waitUntil: "networkidle" });
  await openManage();
  await plan().locator("summary", { hasText: /^\s*Goal$/ }).click();
  const gf = page.getByRole("form", { name: "New goal" });
  await gf.getByLabel("Goal title").fill("Halve page load time");
  await gf.getByLabel("Goal target date").fill("2026-12-20");
  await gf.getByRole("button", { name: "Add goal" }).click();
  await plan().locator(".g7-pill", { hasText: "Halve page load time" }).waitFor();
  const manage = plan().locator("details.g7-manage");
  if (!(await manage.evaluate((d) => d.open))) await manage.locator("summary").click();
  await manage.locator("summary", { hasText: /^\s*Cycle$/ }).click();
  const cf = page.getByRole("form", { name: "New cycle" });
  await cf.getByLabel("Cycle name").fill("Sprint 13");
  await cf.getByLabel("Cycle starts").fill("2026-12-10");
  await cf.getByLabel("Cycle ends").fill("2026-12-01");
  await cf.getByRole("button", { name: "Add cycle" }).click();
  await cf.getByRole("alert").getByText("on or after the start date").waitFor();
  if ((await cf.getByLabel("Cycle name").inputValue()) !== "Sprint 13") throw new Error("typed name lost");
  await cf.getByLabel("Cycle ends").fill("2026-12-23");
  await cf.getByRole("button", { name: "Add cycle" }).click();
  await plan().getByRole("link", { name: /^Sprint 13/ }).waitFor();
});

await step("task panel: a task joins the new goal and cycle", async () => {
  const [t] = await db`select t.id from tb_tasks t join tb_columns c on c.id = t.column_id where t.project_id = ${site.id} and not c.is_done and t.goal_id is null limit 1`;
  await page.goto(`${board}?task=${t.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Goal", { exact: true }).selectOption({ label: "Halve page load time" });
  await page.getByLabel("Cycle", { exact: true }).selectOption({ label: "Sprint 13" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await poll(async () => (await db`select g.title, y.name from tb_tasks t left join tb_goals g on g.id = t.goal_id left join tb_cycles y on y.id = t.cycle_id where t.id = ${t.id}`)[0],
    (r) => r.title === "Halve page load time" && r.name === "Sprint 13", "goal/cycle not saved");
});

await step("automation: a new rule runs when a task moves (priority + the demo's 'shipped' label), logged as Rule", async () => {
  await page.goto(board, { waitUntil: "networkidle" });
  await page.locator("summary", { hasText: "Automations" }).click();
  await page.getByRole("list", { name: "Rules" }).getByText("When a task moves to Done, add the label shipped").waitFor();
  const rf = page.getByRole("form", { name: "New rule" });
  await rf.getByLabel("Rule column").selectOption({ label: "Done" });
  await rf.getByLabel("Rule action").selectOption("priority");
  await rf.getByLabel("Rule value").selectOption("low");
  await rf.getByRole("button", { name: "Add rule" }).click();
  await page.getByRole("list", { name: "Rules" }).getByText("When a task moves to Done, set priority to low").waitFor();
  const [t] = await db`select t.id, t.title from tb_tasks t join tb_columns c on c.id = t.column_id where t.project_id = ${site.id} and not c.is_done and t.priority <> 'low' and not ('shipped' = any(t.labels)) limit 1`;
  await page.goto(`${board}?task=${t.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Column", { exact: true }).selectOption({ label: "Done" });
  const r = await poll(async () => (await db`select priority, labels from tb_tasks where id = ${t.id}`)[0], (x) => x.priority === "low" && x.labels.includes("shipped"), "rules did not run");
  const [a] = await db`select text from tb_activity where task_id = ${t.id} and user_name = 'Rule' order by created_at desc limit 1`;
  if (!a?.text.includes("added the label shipped") || !a.text.includes("set priority to low")) throw new Error(`activity: ${a?.text} (${JSON.stringify(r)})`);
});

await step("owner dashboard: workload, a rebalance suggestion that reassigns, activity, goals and cycles", async () => {
  // Make the load uneven: give the owner 6 tasks nobody has started.
  await db`update tb_tasks t set assignee_id = ${ws.user_id}, priority = 'medium', due_date = null from tb_columns c
    where c.id = t.column_id and t.workspace_id = ${ws.id} and t.id in (
      select t2.id from tb_tasks t2 join tb_columns c2 on c2.id = t2.column_id
      where t2.workspace_id = ${ws.id} and not c2.is_done and c2.position = (select min(position) from tb_columns f where f.project_id = t2.project_id)
        and not exists (select 1 from tb_deps d where d.task_id = t2.id) limit 6)`;
  await page.goto(`${base}/app/dashboard`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Team dashboard" }).waitFor();
  for (const h of ["Workload", "Rebalance suggestions", "Team activity, last 8 weeks", "Goals at risk and current cycles"]) await page.getByRole("heading", { name: h }).waitFor();
  await page.locator(".dash-list").getByRole("link", { name: "Sprint 12" }).waitFor();
  if ((await page.locator(".bars .bar").count()) !== 8) throw new Error("not 8 weeks of bars");
  const btn = page.getByRole("list", { name: "Suggestions" }).getByRole("button").first();
  const label = await btn.getAttribute("aria-label");
  const [, to, title] = label.match(/^Move to (.*): “(.*)”$/);
  await btn.click();
  await poll(async () => (await db`select u.name from tb_tasks t join core_users u on u.id = t.assignee_id where t.workspace_id = ${ws.id} and t.title = ${title} limit 1`)[0],
    (r) => r?.name === to, `“${title}” was not moved to ${to}`);
});

await step("member and viewer dashboards show their own view", async () => {
  for (const role of ["member", "viewer"]) {
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await c2.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    const email = `g7-${role}-${Date.now()}@example.com`;
    await p.goto(`${base}/signup`, { waitUntil: "networkidle" });
    await p.getByLabel("Your name").fill(`Robin ${role}`);
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("Password").fill("correct-horse-42");
    await p.getByRole("button", { name: "Create account" }).click();
    await p.waitForURL(/\/app/);
    const [u] = await db`select id from core_users where email = ${email} and app = 'teamboard'`;
    await db`insert into core_members (workspace_id, user_id, role) values (${ws.id}, ${u.id}, ${role})`;
    await db`update core_sessions set workspace_id = ${ws.id} where user_id = ${u.id}`;
    await p.goto(`${base}/app/dashboard`, { waitUntil: "networkidle" });
    if (role === "member") {
      await p.getByRole("heading", { name: "My dashboard" }).waitFor();
      await p.getByRole("heading", { name: "My tasks in current cycles" }).waitFor();
    } else {
      await p.getByText("Project health. You have view-only access.").waitFor();
    }
    if (await p.getByRole("heading", { name: "Rebalance suggestions" }).count()) throw new Error(`${role} sees the team view`);
    await p.getByRole("heading", { name: "Projects" }).waitFor();
    await c2.close();
  }
});

await step("phone: project page and dashboard have no sideways scroll", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
  for (const u of [`/app/p/${site.id}`, "/app/dashboard"]) {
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
