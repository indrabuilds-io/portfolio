// Shared engineering checks across all 11 apps (E1): skip link, friendly 404, account page,
// "Download my data", account activity (audit log) and "Delete my account" with a real (non-demo) account.
// Usage: node scripts/e2e-shared.mjs [app ...]   (the app servers must be running on 9801–9811)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };
const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => !only.length || only.includes(a));
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let failed = 0;
for (const [app, port] of apps) {
  const base = `http://localhost:${port}`;
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const see = (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 20000 });
  const email = `e1-${app}-${Date.now()}@example.com`;
  const password = "correct-horse-42";
  try {
    await page.goto(`${base}/signup`, { waitUntil: "networkidle", timeout: 90000 });
    // Skip link: first Tab stop, and it moves focus to the main content.
    await page.keyboard.press("Tab");
    if ((await page.evaluate(() => document.activeElement?.textContent)) !== "Skip to content") throw new Error("skip link is not the first Tab stop");
    await page.keyboard.press("Enter");
    if ((await page.evaluate(() => document.activeElement?.id)) !== "main") throw new Error("skip link does not move focus to the content");
    await page.getByLabel("Your name").fill("Erin Test");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/app/, { timeout: 60000 });

    await page.getByRole("link", { name: "Account" }).first().click();
    await page.waitForURL(/\/app\/account$/);
    const details = page.getByRole("region", { name: "Your details" });
    await details.getByText(email).waitFor();
    await page.getByRole("region", { name: "Account activity" }).getByText("Account created").waitFor();

    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download my data" }).click()]);
    const data = JSON.parse(await (await import("node:fs/promises")).readFile(await dl.path(), "utf8"));
    if (data.app !== app || data.account?.email !== email) throw new Error("export: wrong account");
    if (!Object.keys(data.data).length) throw new Error("export: no tables");
    if (/password_hash|scrypt\$/.test(JSON.stringify(data))) throw new Error("export contains a password hash");
    if (!dl.suggestedFilename().startsWith(`${app}-my-data-`)) throw new Error(`export file name ${dl.suggestedFilename()}`);

    // Sign out, a wrong password, then the right one: all three show in the activity.
    await page.getByRole("button", { name: "Sign out" }).last().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/app"), { timeout: 30000 });
    await page.goto(`${base}/login`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await see("Email or password is wrong.");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/app/, { timeout: 60000 });
    await page.goto(`${base}/app/account`);
    const log = page.getByRole("region", { name: "Account activity" });
    for (const t of ["Signed in", "Failed sign-in attempt", "Signed out", "Downloaded your data"]) await log.getByText(t, { exact: false }).first().waitFor();

    // Friendly 404 inside and outside the app.
    const nf = await page.goto(`${base}/no-such-page-${Date.now()}`);
    if (nf.status() !== 404) throw new Error(`404 page returned ${nf.status()}`);
    await see("This page does not exist");

    // Delete: wrong confirmation refused, then deleted for real; the login no longer works.
    await page.goto(`${base}/app/account`);
    const del = page.getByRole("form", { name: "Delete account" });
    await del.getByLabel("Type DELETE to confirm").fill("delete");
    await del.getByRole("button", { name: "Delete my account" }).click();
    await see("Type DELETE (in capitals) to confirm.");
    await del.getByLabel("Type DELETE to confirm").fill("DELETE");
    await del.getByRole("button", { name: "Delete my account" }).click();
    await page.waitForURL(/\/\?deleted=1$/, { timeout: 60000 });
    const after = await ctx.request.get(`${base}/app/account`, { maxRedirects: 0 });
    if (after.status() < 300 || after.status() >= 400) throw new Error(`account page after deletion returned ${after.status()}`);
    await page.goto(`${base}/login`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await see("Email or password is wrong.");

    // Demo workspaces cannot be deleted.
    await page.goto(base);
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    await page.goto(`${base}/app/account`);
    await see("there is nothing to delete");
    if (errors.length) throw new Error(`browser errors: ${errors.slice(0, 2).join(" | ")}`);
    console.log("✓", app);
  } catch (e) {
    failed++;
    console.log("✗", app, "\n ", e.message.split("\n")[0]);
    await page.screenshot({ path: path.join(os.tmpdir(), `e1-fail-${app}.png`) }).catch(() => {});
  }
  await ctx.close();
}
await browser.close();
console.log(failed ? `✗ ${failed} app(s) failed` : `✓ all ${apps.length} apps`);
process.exitCode = failed ? 1 : 0;
