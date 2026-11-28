// ClientSpace G8: several projects per client, client onboarding (setup checklist + portal welcome), permissions
// (restricted clients, view-only portal), agency brand (name, colour, logo) and wider search.
// Usage: node tests/e2e-g8.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9804";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
};
watch(page);
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "clientspace-g8-fail.png"), fullPage: true }).catch(() => {}); }
};
const poll = async (q, ok, what) => { for (let i = 0; i < 40; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id, w.name from core_workspaces w where w.app = 'clientspace' and w.is_demo order by w.created_at desc limit 1`;
const [bright] = await db`select id from cs_clients where workspace_id = ${ws.id} and name like 'Bright%'`;
let clientId = "";
let token = "";

await step("projects: the demo client has two; picking one filters the approvals", async () => {
  await page.goto(`${base}/app/c/${bright.id}?tab=approvals`, { waitUntil: "networkidle" });
  const bar = page.getByRole("navigation", { name: "Projects" });
  await bar.getByRole("link", { name: /^Website redesign · \d+%$/ }).waitFor();
  const all = await db`select title, p.name from cs_approvals a join cs_projects p on p.id = a.project_id where a.client_id = ${bright.id}`;
  await bar.getByRole("link", { name: "Brand refresh" }).click();
  await page.waitForURL(/p=/);
  await page.getByText("Showing Brand refresh only.").waitFor();
  for (const a of all) {
    const n = await page.getByRole("link", { name: new RegExp(a.title) }).count();
    if ((a.name === "Brand refresh") !== (n > 0)) throw new Error(`${a.title} (${a.name}) shown: ${n > 0}`);
  }
  // The tab links keep the project.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /^Progress/ }).click();
  await page.waitForURL(/tab=progress&p=/);
});

await step("new client → setup checklist; a kit starts the first project", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  await page.locator("summary", { hasText: "New client" }).click();
  await page.getByLabel("Company").fill(`Kestrel Labs ${Date.now() % 100000}`);
  await page.getByLabel("Contact person").fill("Asha Rao");
  await page.getByLabel("Contact email").fill("asha@kestrel.example");
  await page.getByRole("button", { name: "Create client space" }).click();
  await page.waitForURL(/\/app\/c\/[0-9a-f-]+\/setup$/);
  clientId = page.url().split("/c/")[1].split("/")[0];
  token = (await db`select portal_token from cs_clients where id = ${clientId}`)[0].portal_token;
  await page.getByText("0 of 4 steps done").waitFor();
  const f = page.getByRole("form", { name: "New project" });
  await f.getByLabel("Project name").fill("Launch site");
  await f.getByLabel(/Website/).check();
  await f.getByRole("button", { name: "Start project" }).click();
  await page.getByText("1 of 4 steps done").waitFor();
  const [r] = await db`select (select count(*)::int from cs_milestones where project_id = p.id) m, (select count(*)::int from cs_requests where project_id = p.id) q
    from cs_projects p where p.client_id = ${clientId} and p.name = 'Launch site'`;
  if (!r || r.m !== 5 || r.q !== 3) throw new Error(`kit: ${JSON.stringify(r)}`);
});

await step("access: only chosen teammates, client view only; welcome note marks the link shared", async () => {
  const f = page.getByRole("form", { name: "Access" });
  await f.getByLabel("Only owners, admins and the people I choose").check();
  await f.getByLabel("View and upload only (no approvals)").check();
  await f.getByRole("button", { name: "Save access" }).click();
  await page.getByText("2 of 4 steps done").waitFor();
  const [c] = await db`select restricted, can_approve from cs_clients where id = ${clientId}`;
  if (!c.restricted || c.can_approve) throw new Error(`access: ${JSON.stringify(c)}`);
  const note = await page.getByLabel("Welcome note", { exact: true }).inputValue();
  if (!note.startsWith("Hi Asha,") || !note.includes(`/portal/${token}`) || !note.includes("see work as it is ready")) throw new Error(`note: ${note.slice(0, 80)}`);
  await page.getByRole("button", { name: "Copy welcome note" }).click();
  await page.getByText("3 of 4 steps done").waitFor();
});

await step("portal: welcome card until 'Got it'; view-only hides Approve", async () => {
  await db`insert into cs_approvals (workspace_id, client_id, title, status) values (${ws.id}, ${clientId}, 'Logo concepts', 'pending')`;
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await c2.newPage();
  watch(p);
  await p.goto(`${base}/portal/${token}`, { waitUntil: "networkidle" });
  const w = p.getByRole("region", { name: "Welcome" });
  await w.getByText(/^Welcome to your space with /).waitFor();
  await p.getByText("View only: reply to your contact").waitFor();
  if (await p.getByRole("button", { name: "Approve" }).count()) throw new Error("Approve shown on a view-only portal");
  await w.getByRole("button", { name: "Got it" }).click();
  await w.waitFor({ state: "detached" });
  await poll(async () => (await db`select welcomed_at from cs_clients where id = ${clientId}`)[0].welcomed_at, Boolean, "welcomed_at not set");
  await p.reload({ waitUntil: "networkidle" });
  if (await p.getByRole("region", { name: "Welcome" }).count()) throw new Error("welcome card came back");
  await c2.close();
  await page.goto(`${base}/app/c/${clientId}/setup`, { waitUntil: "networkidle" });
  await page.getByText("4 of 4 steps done").waitFor();
  await page.getByRole("link", { name: "Open client space" }).waitFor();
});

await step("a project picked on the client page files new milestones under it", async () => {
  const [p] = await db`select id from cs_projects where client_id = ${clientId}`;
  await page.goto(`${base}/app/c/${clientId}?tab=progress&p=${p.id}`, { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "Add a milestone" });
  await f.getByLabel("Milestone title").fill("Analytics set up");
  await f.getByRole("button", { name: "Add" }).click();
  await poll(async () => (await db`select project_id from cs_milestones where client_id = ${clientId} and title = 'Analytics set up'`)[0]?.project_id,
    (x) => x === p.id, "milestone not filed under the project");
});

await step("brand: name and logo show on the portal; SVG logos refused", async () => {
  await page.goto(`${base}/app/brand`, { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "Agency brand" });
  const svg = path.join(os.tmpdir(), "g8-logo.svg");
  writeFileSync(svg, `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
  await f.getByLabel("Logo file").setInputFiles(svg);
  await f.getByLabel("Agency name clients see").fill("Studio Nine");
  await f.getByRole("button", { name: "Save brand" }).click();
  await f.getByText("Use a PNG, JPEG or WebP image for the logo.").waitFor();
  if ((await f.getByLabel("Agency name clients see").inputValue()) !== "Studio Nine") throw new Error("typed name lost after the refusal");
  const png = path.join(os.tmpdir(), "g8-logo.png");
  writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  await f.getByLabel("Logo file").setInputFiles(png);
  await f.getByRole("button", { name: "Save brand" }).click();
  await f.getByText("Brand saved. Client portals use it now.").waitFor();
  const r = await page.request.get(`${base}/portal/${token}`);
  const html = await r.text();
  if (!html.includes("Shared by <!-- -->Studio Nine") && !html.includes("Shared by Studio Nine")) throw new Error("portal does not show the brand name");
  const logo = await page.request.get(`${base}/api/portal/${token}/logo`);
  if (logo.status() !== 200 || logo.headers()["content-type"] !== "image/png") throw new Error(`logo: ${logo.status()} ${logo.headers()["content-type"]}`);
  const bad = await page.request.get(`${base}/api/portal/${"x".repeat(24)}/logo`);
  if (bad.status() !== 404) throw new Error("logo served without a valid link");
});

await step("permissions: a member cannot see the restricted client until given access", async () => {
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await c2.newPage();
  watch(p);
  const email = `g8-member-${Date.now()}@example.com`;
  await p.goto(`${base}/signup`, { waitUntil: "networkidle" });
  await p.getByLabel("Your name").fill("Robin Member");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password").fill("correct-horse-42");
  await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL(/\/app/);
  const [u] = await db`select id from core_users where email = ${email} and app = 'clientspace'`;
  await db`insert into core_members (workspace_id, user_id, role) values (${ws.id}, ${u.id}, 'member')`;
  await db`update core_sessions set workspace_id = ${ws.id} where user_id = ${u.id}`;
  const name = (await db`select name from cs_clients where id = ${clientId}`)[0].name;
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  await p.getByRole("link", { name: /Brightlabs/ }).first().waitFor();
  if (await p.getByText(name).count()) throw new Error("restricted client listed for a member");
  const direct = await p.goto(`${base}/app/c/${clientId}`);
  if (direct.status() !== 404) throw new Error(`direct link gave ${direct.status()}`);
  await p.goto(`${base}/app/approvals`, { waitUntil: "networkidle" });
  if (await p.getByText("Logo concepts").count()) throw new Error("restricted approval in the member's queue");
  // The owner gives Robin access.
  await page.goto(`${base}/app/c/${clientId}?tab=access`, { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "Access" });
  await f.getByLabel(/Robin Member/).check();
  await f.getByRole("button", { name: "Save access" }).click();
  await f.getByText("Access saved.").waitFor();
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  await p.getByText(name).first().waitFor();
  const ok = await p.goto(`${base}/app/c/${clientId}?tab=access`, { waitUntil: "networkidle" });
  if (ok.status() !== 200) throw new Error("member with access gets " + ok.status());
  await p.getByText("Only owners and admins can change access.").waitFor();
  await c2.close();
});

await step("search: approvals and projects are found from Ctrl+K", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  await page.keyboard.press("Control+k");
  const d = page.getByRole("dialog", { name: "Command centre" });
  await d.getByRole("combobox").fill("Pricing page");
  await d.getByRole("option").filter({ hasText: "Pricing page" }).first().waitFor();
  await d.getByRole("combobox").fill("Brand refresh");
  await d.getByRole("option").filter({ hasText: "Brand refresh" }).first().click();
  await page.waitForURL(/\/app\/c\/[0-9a-f-]+\?p=/);
});

await step("phone: client page, setup and brand have no sideways scroll", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
  for (const u of [`/app/c/${bright.id}`, `/app/c/${clientId}/setup`, "/app/brand", `/portal/${token}`]) {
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
