// Explains phone sideways scroll: prints the ancestor chain (width, padding, min-width) of the first element that sticks out.
// Usage: node scripts/qa-wide.mjs <baseUrl> <path> [--demo]
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [base, p = "/app", flag] = process.argv.slice(2);
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined;
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
if (flag === "--demo") {
  await page.goto(base);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app/, { timeout: 90000 });
}
await page.goto(base + p, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
console.log(await page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const all = [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > vw + 1);
  // deepest element whose children all fit = the real culprit
  const leaf = all.find((el) => ![...el.children].some((c) => c.getBoundingClientRect().right > vw + 1)) ?? all[0];
  if (!leaf) return "no overflow";
  const lines = [];
  for (let el = leaf; el && el !== document.documentElement; el = el.parentElement) {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    lines.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} w=${Math.round(r.width)} left=${Math.round(r.left)} right=${Math.round(r.right)} pad=${s.paddingLeft}/${s.paddingRight} disp=${s.display} minW=${s.minWidth} cols=${s.gridTemplateColumns?.slice(0, 40)}`);
  }
  return `vw=${vw}\n` + lines.join("\n");
}));
await browser.close();
