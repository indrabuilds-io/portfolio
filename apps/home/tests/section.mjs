// Screenshot one home section after scrolling to it like a person (so scroll-reveal runs).
// Usage: node tests/section.mjs [baseUrl] <sectionId> [light|dark]   → .shots/section-<id>-<theme>.png
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [base = "http://localhost:9800", id = "contact", theme = "light"] = process.argv.slice(2);
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".shots");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const browser = await chromium.launch({ executablePath: build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: "theme", value: theme, domain: new URL(base).hostname, path: "/" }]);
const page = await ctx.newPage();
await page.goto(base, { waitUntil: "networkidle" });
const target = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top + scrollY - 70);
for (let y = 0; y < target; y += 500) { await page.evaluate((t) => scrollTo(0, t), y); await page.waitForTimeout(120); }
await page.evaluate((t) => scrollTo(0, t), target);
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(shots, `section-${id}-${theme}.png`) });
console.log(`✓ section-${id}-${theme}.png`);
await browser.close();
