// Screenshots of the portfolio home (desktop light, desktop dark, phone) + console-error check.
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

const browser = await chromium.launch({ executablePath: exe });
const errors = [];
for (const [name, opts] of [
  ["desktop-light", { viewport: { width: 1440, height: 900 }, colorScheme: "light" }],
  ["desktop-dark", { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }],
  ["phone", { viewport: { width: 390, height: 844 }, colorScheme: "light" }],
]) {
  const page = await (await browser.newContext(opts)).newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true, caret: "initial" });
  console.log("✓", name);
}
console.log(errors.length ? `✗ console errors:\n  ${errors.join("\n  ")}` : "✓ no console errors");
if (errors.length) process.exitCode = 1;
await browser.close();
