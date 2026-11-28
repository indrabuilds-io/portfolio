// Saved filters + bulk actions on the main lists (G2f), per app in a fresh demo.
// Usage: node scripts/e2e-lists.mjs [app ...]   (the app servers must be running via scripts/dev.mjs)
// LISTS: the list path, a filter query to save, the bulk form id, one operation and how to check it in the database.
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };
const LISTS = {
  docudesk: { path: "/app", query: "?sort=name", form: "bulk-docs", op: "archive", danger: false,
    check: async (db, ws, ids) => (await db`select count(*)::int n from dd_documents where workspace_id = ${ws} and id = any(${ids}) and archived_at is not null`)[0].n },
  helpdesk: { path: "/app", query: "?q=refund", form: "bulk-tickets", op: "solved", danger: false,
    check: async (db, ws, ids) => (await db`select count(*)::int n from hd_tickets where workspace_id = ${ws} and number = any(${ids.map(Number)}) and status = 'solved'`)[0].n },
  bugboard: { path: "/app", query: "?sort=oldest", form: "bulk-bugs", op: "high", danger: false,
    check: async (db, ws, ids) => (await db`select count(*)::int n from bb_bugs where workspace_id = ${ws} and id = any(${ids}) and priority = 'high'`)[0].n },
  stockpilot: { path: "/app/products", query: "?sort=stock", form: "bulk-products", op: "archive", danger: true,
    check: async (db, ws, ids) => (await db`select count(*)::int n from sp_products where workspace_id = ${ws} and id = any(${ids}) and archived`)[0].n },
  outreachos: { path: "/app", query: "?q=react", form: "bulk-jobs", op: "applied", danger: false,
    check: async (db, ws, ids) => (await db`select count(*)::int n from oo_jobs where workspace_id = ${ws} and id = any(${ids}) and status = 'applied'`)[0].n },
};

const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => LISTS[a] && (!only.length || only.includes(a)));
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let failed = 0;
for (const [app, port] of apps) {
  const L = LISTS[app];
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `lists-fail-${app}.png`), fullPage: true }).catch(() => {}); }
  };
  const views = () => page.getByRole("navigation", { name: "Saved views" });
  console.log(app);
  try {
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    const [ws] = await db`select id from core_workspaces where app = ${app} and is_demo order by created_at desc limit 1`;

    await step("save a filtered view, reopen it from its chip, remove it", async () => {
      await page.goto(`${base}${L.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      if (await views().getByRole("link").count()) throw new Error("views listed before any were saved");
      if (await views().getByRole("button", { name: "Save this view" }).count()) throw new Error("offered to save a view with no filters");
      await page.goto(`${base}${L.path}${L.query}`, { waitUntil: "networkidle" });
      await views().getByRole("button", { name: "Save this view" }).click();
      await page.getByRole("textbox", { name: "View name" }).fill("My test view");
      await page.getByRole("form", { name: "Save this view" }).getByRole("button", { name: "Save" }).click();
      await page.getByRole("status").getByText("Saved “My test view”.").waitFor();
      const chip = views().getByRole("link", { name: "My test view" });
      await chip.waitFor();
      if ((await chip.locator("xpath=..").getAttribute("aria-current")) !== "true") throw new Error("current view not marked");
      await page.goto(`${base}${L.path}`, { waitUntil: "networkidle" });
      await views().getByRole("link", { name: "My test view" }).click();
      await page.waitForURL((u) => u.search === L.query);
      await views().getByRole("button", { name: "Remove saved view My test view" }).click();
      await views().getByRole("link", { name: "My test view" }).waitFor({ state: "detached" });
    });

    await step(`bulk: select two, ${L.op}${L.danger ? " (asks to confirm)" : ""}, rows change`, async () => {
      await page.goto(`${base}${L.path}`, { waitUntil: "networkidle" });
      const boxes = page.locator(`input.bulk-check[form="${L.form}"]`);
      if ((await boxes.count()) < 2) throw new Error("fewer than two rows with checkboxes");
      const ids = [await boxes.nth(0).getAttribute("value"), await boxes.nth(1).getAttribute("value")];
      await boxes.nth(0).check(); await boxes.nth(1).check();
      const bar = page.getByRole("form", { name: /^Bulk actions on/ });
      await bar.getByText(/^2 .* selected$/).waitFor();
      await bar.getByLabel("Bulk action").selectOption(L.op);
      await bar.getByRole("button", { name: "Apply" }).click();
      if (L.danger) await bar.getByRole("button", { name: /^Confirm:/ }).click();
      await bar.getByRole("status").waitFor({ timeout: 30000 });
      if ((await L.check(db, ws.id, ids)) !== 2) throw new Error(`database shows the change on ${await L.check(db, ws.id, ids)} of 2`);
    });

    await step("select all toggles every row; phone has no sideways scroll", async () => {
      await page.goto(`${base}${L.path}`, { waitUntil: "networkidle" });
      const boxes = page.locator(`input.bulk-check[form="${L.form}"]`);
      await boxes.first().check();
      const bar = page.getByRole("form", { name: /^Bulk actions on/ });
      await bar.getByRole("checkbox", { name: /^Select all/ }).check();
      const n = await boxes.count();
      await bar.getByText(new RegExp(`^${n} .* selected$`)).waitFor();
      await bar.getByRole("checkbox", { name: /^Select all/ }).uncheck();
      if (await boxes.evaluateAll((bs) => bs.some((b) => b.checked))) throw new Error("rows still checked");
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
      await m.goto(`${base}${L.path}`, { waitUntil: "networkidle" });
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
