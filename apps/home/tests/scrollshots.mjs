// Scroll the home page top to bottom and save one screenshot per screen (desktop, light) → .shots/scroll-NN.png
// Usage: node tests/scrollshots.mjs [baseUrl]   (SCROLL_PHONE=1 for a 390px phone)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9800";
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".shots");
mkdirSync(shots, { recursive: true });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const phone = !!process.env.SCROLL_PHONE;
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: "theme", value: "light", domain: new URL(base).hostname, path: "/" }]);
const page = await ctx.newPage();
await page.goto(base, { waitUntil: "networkidle" });
await page.waitForTimeout(Number(process.env.LOOK_WAIT ?? 2000));
const h = await page.evaluate(() => document.documentElement.scrollHeight);
const vh = phone ? 844 : 900;
const tag = phone ? "p" : "d";
let i = 0;
for (let y = 0; y < h && i < 30; y += vh - 60, i++) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  await page.waitForTimeout(700);
  await page.evaluate(() => Promise.all([...document.images].filter((im) => { const r = im.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })
    .map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 4000); })))));
  await page.screenshot({ path: path.join(shots, `scroll-${tag}-${String(i).padStart(2, "0")}.png`), caret: "initial" });
}
console.log(`✓ ${i} shots, page height ${h}px`);
await browser.close();
