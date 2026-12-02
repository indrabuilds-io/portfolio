// Captures the landing-page tour pictures for each app from a fresh demo workspace:
//   apps/<app>/public/tour-1..3.jpg (desktop 1440×900 @1.5x) and shot-phone.jpg (iPhone 390×844 @3x).
// Usage: node scripts/make-tour-shots.mjs [app ...]   (the apps must be running on their usual ports)
// A step is a path, "first:<prefix>" (the first link starting with prefix) or "first:<prefix>|<suffix>".
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const TOUR = {
  docudesk: { port: 9801, steps: ["/app/ask", "first:/app/doc/", "/app/activity"] },
  helpdesk: { port: 9802, steps: ["/app/overview", "/app/kb", "/app/customers"] },
  teamboard: { port: 9803, steps: ["/app/dashboard", "/app/next", "/app/my"] },
  clientspace: { port: 9804, steps: ["first:/app/c/", "/app/approvals", "/app/brand"] },
  bookflow: { port: 9805, steps: ["/app/list", "/app/services", "/app/share"] },
  stockpilot: { port: 9806, steps: ["/app/products", "/app/demand", "/app/orders"] },
  dataclean: { port: 9807, steps: ["first:/app/d/", "first:/app/d/|/report", "first:/app/d/|/compare"] },
  invoiceflow: { port: 9808, steps: ["/app/invoices", "/app/clients", "/app/bank"] },
  bugboard: { port: 9809, steps: ["/app/overview", "/app/releases", "/app/projects"] },
  formforge: { port: 9810, steps: ["first:/app/f/", "first:/app/f/|/r/1", "first:/app/f/|!public"] },
  outreachos: { port: 9811, steps: ["/app/pipeline", "/app/companies", "/app/contacts"] },
};

const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  const skip = page.getByRole("button", { name: "Skip for now" });
  if (await skip.count()) { await skip.click(); await skip.waitFor({ state: "detached" }).catch(() => {}); await page.waitForLoadState("networkidle").catch(() => {}); }
  // The pictures show the product only: hide the "Private demo" notice bar.
  await page.addStyleTag({ content: ".demo-bar { display: none !important; }" }).catch(() => {});
  await page.waitForTimeout(900);
}

async function resolve(page, base, step) {
  if (!step.startsWith("first:")) return step;
  const [prefix, suffix = ""] = step.slice(6).split("|");
  const href = await page.evaluate((p) => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).find((h) => h && h.startsWith(p) && !h.endsWith("/new")), prefix);
  if (!href) throw new Error(`no link starting with ${prefix}`);
  // Keep only the item itself (/app/f/<id>), even when the first link points deeper (/app/f/<id>/r/33).
  const rest = href.slice(prefix.length).split(/[/?#]/)[0];
  const item = prefix + rest;
  if (suffix !== "!public") return item + suffix;
  // "!public": open the item, then follow its public share link (a /f/<token> link outside /app).
  await page.goto(base + item);
  await settle(page);
  const pub = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href).find((h) => /\/f\/[^/?#]+$/.test(new URL(h).pathname) && !new URL(h).pathname.startsWith("/app")));
  if (!pub) throw new Error("no public link on " + item);
  return new URL(pub).pathname;
}

const wanted = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: exe });
for (const [app, cfg] of Object.entries(TOUR)) {
  if (wanted.length && !wanted.includes(app)) continue;
  const base = `http://localhost:${cfg.port}`;
  const out = (f) => path.join(root, "apps", app, "public", f);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 120000 });
  await settle(page);
  let n = 0;
  const urls = [];
  for (const step of cfg.steps) {
    if (step.startsWith("first:")) { await page.goto(`${base}/app`); await settle(page); }
    const url = await resolve(page, base, step);
    await page.goto(base + url);
    await settle(page);
    await page.screenshot({ path: out(`tour-${++n}.jpg`), type: "jpeg", quality: 84, caret: "initial" });
    urls.push(url);
    console.log(app, n, url);
  }
  // The same tour pages on an iPhone (shown beside the desktop picture).
  const tp = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "light", isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
  const tpp = await tp.newPage();
  for (const [i, url] of urls.entries()) {
    await tpp.goto(base + url);
    await settle(tpp);
    await tpp.screenshot({ path: out(`tour-${i + 1}-phone.jpg`), type: "jpeg", quality: 84, caret: "initial" });
  }
  await tp.close();
  // Phone picture: same session cookies, iPhone-sized viewport.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: "light", isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
  const pp = await phone.newPage();
  await pp.goto(`${base}/app`);
  await settle(pp);
  await pp.screenshot({ path: out("shot-phone.jpg"), type: "jpeg", quality: 84, caret: "initial" });
  console.log(app, "phone");
  await phone.close();
  await ctx.close();
}
await browser.close();
