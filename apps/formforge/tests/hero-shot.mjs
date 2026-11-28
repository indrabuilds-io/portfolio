// Captures the landing-page hero picture (public/shot-light.png) from a fresh demo workspace,
// plus a dark-mode check picture in .shots/dark.png (not published).
// Usage: node tests/hero-shot.mjs [baseUrl]
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9810";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "public", "shot-light.png");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);

const browser = await chromium.launch({ executablePath: exe });
for (const [scheme, file, scale] of [["light", out, 1.5], ["dark", path.join(here, "..", ".shots", "dark.png"), 1]]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/);
  await page.getByRole("link", { name: "Customer feedback" }).click();
  await page.waitForURL(/\/app\/f\//);
  await page.goto(`${page.url()}?tab=analytics`);
  await page.getByRole("img", { name: /Answers per day/ }).waitFor();
  await page.mouse.move(5, 890);
  // Hide the "Get started" card the way a visitor would (it is dismissible), so the picture shows the product.
  { const skip = page.getByRole("button", { name: "Skip for now" }); if (await skip.count()) { await skip.click(); await skip.waitFor({ state: "detached" }); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600); } }
  await page.screenshot({ path: file, caret: "initial" });
  console.log("saved", file);
  await ctx.close();
}
await browser.close();
