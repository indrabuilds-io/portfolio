// Probe: focus a control by its aria-label with the keyboard and print its focus styles over time.
// Usage: node scripts/qa-focus.mjs <url> "<aria-label>"   (DEMO=1 to sign in to the demo first)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [url, label] = process.argv.slice(2);
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const browser = await chromium.launch({ executablePath: build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (process.env.THEME) await ctx.addCookies([{ name: "theme", value: process.env.THEME, domain: new URL(url).hostname, path: "/" }]);
const page = await ctx.newPage();
if (process.env.DEMO) {
  await page.goto(new URL(url).origin);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app/, { timeout: 90000 });
}
await page.goto(url, { waitUntil: "networkidle" });
const el = page.getByLabel(label, { exact: true }).first();
await page.mouse.click(1, 1);
for (let i = 0; i < 60 && !(await el.evaluate((e) => document.activeElement === e)); i++) await page.keyboard.press("Tab");
for (const t of [0, 100, 400]) {
  await page.waitForTimeout(t);
  console.log(t, await el.evaluate((e) => {
    const s = getComputedStyle(e);
    return { active: document.activeElement === e, focus: e.matches(":focus"), fv: e.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth}`, shadow: s.boxShadow, border: s.borderColor, transition: s.transition.slice(0, 80) };
  }));
}
await browser.close();
