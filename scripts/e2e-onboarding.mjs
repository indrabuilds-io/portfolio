// Getting-started checklist (G2d), per app in a fresh demo: starts at 0 (sample data does not count), a visit step and a
// "did it" step tick, Skip hides it, Help brings it back with progress kept.
// Usage: node scripts/e2e-onboarding.mjs [app ...]   (the app servers must be running via scripts/dev.mjs)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };
const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => !only.length || only.includes(a));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let failed = 0;
for (const [app, port] of apps) {
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const { ONBOARDING } = await import(`file://${path.join(root, "apps", app, "lib", "onboarding.ts")}`);
  const { brand } = await import(`file://${path.join(root, "apps", app, "lib", "brand.ts")}`);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const card = () => page.getByRole("region", { name: `Get started with ${brand.name}` });
  const home = () => page.goto(`${base}/app`, { waitUntil: "networkidle" });
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `onboard-fail-${app}.png`), fullPage: true }).catch(() => {}); }
  };
  console.log(app);
  try {
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    const [ws] = await db`select id from core_workspaces where app = ${app} and is_demo order by created_at desc limit 1`;
    let done = 0;

    await step("fresh demo: checklist at 0 of 3 — sample data does not count as the visitor's work", async () => {
      await home();
      await card().getByText("0 of 3 done").waitFor();
      for (const s of ONBOARDING) await card().getByRole("link", { name: s.title, exact: true }).waitFor();
    });

    const visit = ONBOARDING.find((s) => s.visit);
    if (visit) await step(`visit step "${visit.title}" ticks after opening its screen`, async () => {
      await home();
      const hrefs = await page.locator("main a[href^='/app']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
      // A matching link, or a sub-page of one (e.g. a dataset's /report).
      const cands = [visit.href, ...hrefs].flatMap((h) => [h.split(/[?#]/)[0], `${h.split(/[?#]/)[0]}/report`]);
      const target = cands.find((h) => visit.visit.test(h));
      if (!target) throw new Error(`no link on the home screen matches ${visit.visit}`);
      await page.goto(`${base}${target}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500); // the page-view event is sent after render
      await home();
      done++;
      await card().getByText(`${done} of 3 done`).waitFor();
      await card().locator("li.done", { hasText: visit.title }).waitFor();
    });

    const check = ONBOARDING.find((s) => s.check);
    await step(`"did it" step "${check.title}" ticks once the person's own record exists`, async () => {
      // Simulate the person's own work: make one sample row newer than the workspace (the check's own table and rule).
      const m = check.check.match(/from (\w+) r join .* r\.(\w+) > w\.created_at and r\.\w+ <= now\(\) and r\.xmin::text <> w\.xmin::text(?: and (.*))?\) as done/s);
      if (!m) throw new Error("check SQL not in the createdAfterStart shape");
      const [, table, column, extra] = m;
      // A new write (new xmin), dated just now: what the person's own record looks like.
      const res = await db.unsafe(`update ${table} set ${column} = now() where ctid = (select r.ctid from ${table} r where r.workspace_id = $1${extra ? ` and ${extra}` : ""} limit 1)`, [ws.id]);
      if (!res.count) { console.log(`    (no sample ${table} row to simulate with — skipped)`); return; }
      await home();
      done++;
      await card().getByText(`${done} of 3 done`).waitFor();
      await card().locator("li.done", { hasText: check.title }).waitFor();
    });

    await step("Skip hides it; Help brings it back with progress kept", async () => {
      await home();
      await card().getByRole("button", { name: "Skip for now" }).click();
      await card().waitFor({ state: "detached" });
      await home();
      if (await card().count()) throw new Error("card came back after skipping");
      await page.goto(`${base}/app/help`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Show the getting-started checklist again" }).click();
      await page.waitForURL((u) => u.pathname === "/app");
      await card().getByText(`${done} of 3 done`).waitFor();
      await page.goto(`${base}/app/help`, { waitUntil: "networkidle" });
      if (await page.getByRole("button", { name: "Show the getting-started checklist again" }).count()) throw new Error("Help still offers it while it is shown");
    });

    await step("phone: no sideways scroll on the home screen with the checklist", async () => {
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
      await m.goto(`${base}/app`, { waitUntil: "networkidle" });
      await m.getByRole("region", { name: `Get started with ${brand.name}` }).waitFor();
      if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("sideways scroll");
      await m.context().close();
    });

    await step("no browser errors", async () => {
      if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
    });
  } catch (e) {
    failed++;
    console.log(`  ✗ setup: ${e.message.split("\n")[0]}`);
  } finally {
    await ctx.close();
    await db.end();
  }
}
await browser.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
