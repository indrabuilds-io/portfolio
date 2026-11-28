// Visual check of the home page (U3): first screen at desktop light, desktop dark and phone, after the entrance animation.
// Usage: node tests/look.mjs [baseUrl] [#section]   → .shots/look-*.png
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9800";
const hash = process.argv[3] ?? "";
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".shots");
mkdirSync(shots, { recursive: true });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const host = new URL(base).hostname;
const name = hash ? hash.replace(/\W+/g, "") : "top";
const only = process.env.LOOK_ONLY; // e.g. LOOK_ONLY=phone (one shot per run keeps the headless browser's memory low)
for (const [kind, opts, theme] of [
  ["desktop-light", { viewport: { width: 1440, height: 900 } }, "light"],
  ["desktop-dark", { viewport: { width: 1440, height: 900 } }, "dark"],
  ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, "light"],
].filter(([k]) => !only || k === only)) {
  const ctx = await browser.newContext(opts);
  await ctx.addCookies([{ name: "theme", value: theme, domain: host, path: "/" }]);
  const page = await ctx.newPage();
  await page.goto(`${base}/${hash}`, { waitUntil: "networkidle" });
  // Wait only for images on the first screen (waiting on every lazy image crashed the headless phone renderer).
  await page.evaluate(() => Promise.all([...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight)
    .map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; })))));
  await page.waitForTimeout(Number(process.env.LOOK_WAIT ?? 1200)); // let the entrance animation finish
  await page.screenshot({ path: path.join(shots, `look-${name}-${kind}.png`), caret: "initial" });
  console.log(`✓ look-${name}-${kind}.png`);
  await ctx.close();
}
await browser.close();
