// Prints full detail of axe color-contrast + label-content-name-mismatch on one page/theme.
// Usage: node scripts/qa-detail.mjs <url> <light|dark> [width]
import { chromium } from "playwright";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [url, theme = "light", width = "1440"] = process.argv.slice(2);
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: Number(width), height: 900 } });
await ctx.addCookies([{ name: "theme", value: theme, domain: new URL(url).hostname, path: "/" }]);
const page = await ctx.newPage();
if (process.env.DEMO) {
  await page.goto(new URL(url).origin);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app/, { timeout: 90000 });
}
await page.goto(url, { waitUntil: "networkidle" });
// FOLLOW=/app/releases/ → open the first link on the page whose path starts with that (demo ids differ per session)
if (process.env.FOLLOW) {
  const href = await page.evaluate((pre) => [...document.querySelectorAll("a[href]")].map((a) => new URL(a.href).pathname).find((p) => p.startsWith(pre) && p !== pre), process.env.FOLLOW);
  if (!href) throw new Error(`no link starting with ${process.env.FOLLOW}`);
  await page.goto(new URL(url).origin + href, { waitUntil: "networkidle" });
  console.log(`(followed ${href})`);
}
await page.waitForTimeout(Number(process.env.WAIT ?? 4000));
await page.addScriptTag({ content: readFileSync(path.join(root, "node_modules", "axe-core", "axe.min.js"), "utf8") });
const v = await page.evaluate(async () => {
  const r = await window.axe.run(document, { runOnly: { type: "rule", values: ["color-contrast", "label-content-name-mismatch"] } });
  return r.violations.flatMap((x) => x.nodes.map((n) => {
    const el = document.querySelector(n.target[0]);
    const s = el && getComputedStyle(el);
    return `${x.id} ${n.target.join(" ")} | ${n.any.map((a) => a.message).join(" ").slice(0, 220)} | opacity ${s?.opacity}`;
  }));
});
console.log([...new Set(v)].join("\n"));
await browser.close();
