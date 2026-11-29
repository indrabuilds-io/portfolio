// Live smoke test: for each app, open the landing page, click "Try the live demo",
// and check the dashboard loads with no browser errors. Light on requests (Netlify credits).
// Usage: node scripts/live-smoke.mjs [app ...]   (default: all 11)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

function localChrome() {
  const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(dir)) return undefined;
  const build = readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
  return build && path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}

const ALL = ["docudesk", "helpdesk", "teamboard", "clientspace", "bookflow", "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos"];
const apps = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const browser = await chromium.launch({ executablePath: localChrome() });
let failed = 0;
for (const app of apps) {
  const url = (process.env.SMOKE_URL ?? "https://indrabuilds-{app}.netlify.app").replace("{app}", app);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const t0 = Date.now();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click({ timeout: 20_000 });
    await page.waitForURL(/\/app(\/|$)/, { timeout: 60_000 });
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    const h1 = (await page.locator("h1").first().textContent({ timeout: 10_000 }).catch(() => "")) ?? "";
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (errors.length) {
      failed++;
      console.log(`✗ ${app}: demo opened (${secs}s) but browser errors: ${errors.slice(0, 2).join(" | ").slice(0, 300)}`);
    } else console.log(`✓ ${app}: demo opens "${h1.trim().slice(0, 40)}" (${secs}s)`);
  } catch (e) {
    failed++;
    console.log(`✗ ${app}: ${e.message.split("\n")[0].slice(0, 200)} ${errors.length ? "| " + errors[0].slice(0, 200) : ""}`);
    await page.screenshot({ path: `.shots/live-${app}.png` }).catch(() => {});
  }
  await ctx.close();
}
await browser.close();
process.exitCode = failed ? 1 : 0;
