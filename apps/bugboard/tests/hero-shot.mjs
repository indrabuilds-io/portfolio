// Captures the landing-page hero picture (public/shot-light.png) from a fresh demo workspace.
// Usage: node tests/hero-shot.mjs [baseUrl]
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9809";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "shot-light.png");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);

const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, colorScheme: "light" });
const page = await ctx.newPage();
await page.goto(base);
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app$/);
await page.getByText("Checkout button is cut off").first().waitFor();
await page.waitForLoadState("networkidle");
await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
await page.mouse.move(5, 890); // no hover menus in the picture
// Hide the "Get started" card the way a visitor would (it is dismissible), so the picture shows the product.
{ const skip = page.getByRole("button", { name: "Skip for now" }); if (await skip.count()) { await skip.click(); await skip.waitFor({ state: "detached" }); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600); } }
await page.screenshot({ path: out, caret: "initial" });
console.log("saved", out);
// Dark-mode check picture (not published)
const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
const d = await dark.newPage();
await d.goto(base);
await d.getByRole("button", { name: /Try the live demo/ }).first().click();
await d.waitForURL(/\/app$/);
await d.getByText("Checkout button is cut off").first().waitFor();
await d.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
await d.screenshot({ path: path.join(path.dirname(out), "..", ".shots", "dark.png") });
await browser.close();
