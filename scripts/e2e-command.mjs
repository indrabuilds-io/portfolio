// Ctrl+K command centre, keyboard shortcuts, usage events and the command_centre flag (G2a), in a fresh demo per app.
// Usage: node scripts/e2e-command.mjs [app ...]   (the app servers must be running on 9801–9811 via scripts/dev.mjs)
// It reads each app's own lib/search.ts to pick a real record from the demo data, so it works for every app.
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
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

let failed = 0;
for (const [i, [app, port]] of apps.entries()) {
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const { SEARCH } = await import(`file://${path.join(root, "apps", app, "lib", "search.ts")}`);
  const { create } = await import(`file://${path.join(root, "apps", app, "lib", "brand.ts")}`);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const dialog = () => page.getByRole("dialog", { name: "Command centre" });
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `cmd-fail-${app}.png`) }).catch(() => {}); }
  };
  console.log(app);
  try {
    const started = new Date();
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    await page.waitForLoadState("networkidle");

    // A real record from this demo workspace, found with the app's own first search source.
    const [ws] = await db`select id from core_workspaces where app = ${app} and is_demo order by created_at desc limit 1`;
    const rows = await db.unsafe(SEARCH[0].sql, [ws.id, "%"]);
    if (!rows.length) throw new Error(`no ${SEARCH[0].group} in the demo`);
    const row = rows[0];
    const word = String(row.label).split(/[^A-Za-z]+/).filter((w) => w.length >= 4).sort((a, b) => b.length - a.length)[0] ?? String(row.label).slice(0, 3);
    const want = SEARCH[0].href(row);

    await step("Ctrl+K opens the command centre with screens, create commands and the shortcuts entry", async () => {
      await page.getByRole("button", { name: /^Search…/ }).first().waitFor();
      await page.keyboard.press("Control+k");
      await dialog().waitFor();
      if (!(await page.evaluate(() => document.activeElement?.getAttribute("role") === "combobox"))) throw new Error("search box not focused");
      for (const c of create) await dialog().getByRole("option", { name: c.label, exact: true }).waitFor();
      await dialog().getByRole("option", { name: "Account and team" }).waitFor();
      await dialog().getByRole("option", { name: "Keyboard shortcuts" }).waitFor();
    });

    await step(`search finds "${row.label}" and Enter-free click opens it`, async () => {
      await dialog().getByRole("combobox").fill(word);
      const opt = dialog().getByRole("option").filter({ hasText: String(row.label) }).first();
      await opt.waitFor({ timeout: 15000 });
      await opt.click();
      await page.waitForURL((u) => decodeURIComponent(u.pathname + u.search) === want, { timeout: 30000 });
      if (await dialog().count()) throw new Error("dialog stayed open");
    });

    await step("arrow keys + Enter, Recent list, Esc returns focus", async () => {
      await page.waitForLoadState("networkidle");
      await page.keyboard.press("Control+k");
      await dialog().getByText("Recent", { exact: true }).waitFor();
      await dialog().getByRole("option").filter({ hasText: String(row.label) }).first().waitFor();
      await page.keyboard.press("ArrowDown");
      const sel = await dialog().locator('[role="option"][aria-selected="true"]').count();
      if (sel !== 1) throw new Error(`${sel} options selected`);
      await dialog().getByRole("combobox").fill("zzqxnothing");
      await dialog().getByText("No records match").waitFor({ timeout: 15000 });
      await dialog().getByRole("combobox").fill("account");
      await page.keyboard.press("Enter");
      await page.waitForURL(/\/app\/account$/, { timeout: 30000 });
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: /^Search…/ }).first().focus();
      await page.keyboard.press("Control+k");
      await dialog().waitFor();
      await page.keyboard.press("Escape");
      if (await dialog().count()) throw new Error("Esc did not close");
      if (!(await page.evaluate(() => document.activeElement?.classList.contains("cmd-trigger")))) throw new Error("focus not returned");
    });

    await step("? shows the shortcuts list, / opens search, N opens the first create screen", async () => {
      await page.locator("main h1").first().click(); // focus the page, not a field
      await page.keyboard.press("?");
      const sc = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      await sc.waitFor();
      if ((await sc.locator("tr").count()) < 6) throw new Error("shortcuts table too short");
      await page.keyboard.press("Escape");
      await page.keyboard.press("/");
      await dialog().waitFor();
      await page.keyboard.press("Escape");
      await page.keyboard.press("n");
      await page.waitForURL((u) => u.pathname === new URL(create[0].href, base).pathname, { timeout: 30000 });
    });

    await step("phone: header search button opens the same command centre", async () => {
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })).newPage();
      await m.goto(`${base}/app`, { waitUntil: "networkidle" });
      await m.locator(".mobile-top").getByRole("button", { name: "Search and commands" }).tap();
      await m.getByRole("dialog", { name: "Command centre" }).waitFor();
      if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("sideways scroll");
      await m.context().close();
    });

    await step("usage events: recorded, anonymous, no record ids", async () => {
      const ev = await db`select name, path from core_events where app = ${app} and created_at >= ${started}`;
      const names = new Set(ev.map((e) => e.name));
      for (const n of ["page_view", "command_open", "command_search", "command_used", "shortcuts_open"]) if (!names.has(n)) throw new Error(`no ${n} event`);
      const bad = ev.find((e) => UUID.test(e.path) || /\/\d+(\/|$)/.test(e.path));
      if (bad) throw new Error(`event path keeps an id: ${bad.path}`);
      const cols = (await db`select column_name from information_schema.columns where table_name = 'core_events'`).map((c) => c.column_name).sort();
      if (cols.join() !== "app,created_at,id,name,path") throw new Error(`core_events columns: ${cols}`);
    });

    if (i === 0) await step("flag command_centre off hides it (within 30 s), default brings it back", async () => {
      await db`insert into core_flags (app, key, enabled) values (${app}, 'command_centre', false) on conflict (app, key) do update set enabled = false`;
      await page.waitForTimeout(31000);
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      if (await page.getByRole("button", { name: /^Search…|^Search and commands$/ }).count()) throw new Error("still shown with the flag off");
      await page.keyboard.press("Control+k");
      if (await dialog().count()) throw new Error("Ctrl+K still works with the flag off");
      await db`delete from core_flags where app = ${app} and key = 'command_centre'`;
      await page.waitForTimeout(31000);
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Search…/ }).first().waitFor();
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
