// Visual check of an app's signed-in screens (U2/U5): opens the live demo, then screenshots the given paths.
// Usage: node tests/applook.mjs http://localhost:9801 /app /app/activity   → .shots/app-<port>-<path>.png
// Env: LOOK_WAIT (ms after load, default 2500), LOOK_PHONE=1 for a 390 px wide shot too.
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [base = "http://localhost:9801", ...paths] = process.argv.slice(2);
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".shots");
mkdirSync(shots, { recursive: true });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const wait = Number(process.env.LOOK_WAIT ?? 2500);
const port = new URL(base).port;
for (const [kind, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ...(process.env.LOOK_PHONE ? [["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]] : [])]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(base);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app/, { timeout: 60000 });
  for (const p of paths.length ? paths : ["/app"]) {
    await page.goto(`${base}${p}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(wait);
    const name = `app-${port}-${p.replace(/\W+/g, "_")}-${kind}.png`;
    await page.screenshot({ path: path.join(shots, name), caret: "initial" });
    console.log(`✓ ${name}`);
  }
  await ctx.close();
}
await browser.close();
