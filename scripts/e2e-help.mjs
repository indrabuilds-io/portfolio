// Help page, What's new and feedback (G2b), per app: a demo visitor (anonymous feedback) and a real account
// (own feedback listed, in the data export, deleted with the account).
// Usage: node scripts/e2e-help.mjs [app ...]   (the app servers must be running on 9801–9811 via scripts/dev.mjs)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };
const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => !only.length || only.includes(a));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const { readmeNotes } = await import(`file://${path.join(root, "packages", "core", "src", "product-notes.ts")}`);

let failed = 0;
for (const [app, port] of apps) {
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const { help } = await import(`file://${path.join(root, "apps", app, "lib", "brand.ts")}`);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `help-fail-${app}.png`), fullPage: true }).catch(() => {}); }
  };
  const marker = `e2e-help ${app} ${Date.now()}`;
  console.log(app);
  try {
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    await page.waitForLoadState("networkidle");

    await step("Help link in the sidebar opens every section with this app's own content", async () => {
      await page.getByRole("link", { name: "Help and feedback" }).first().click();
      await page.waitForURL(/\/app\/help$/);
      for (const h of ["Quick start", "What's new", "Keyboard shortcuts", "Troubleshooting", "Known limits", "Contact and feedback"]) {
        await page.getByRole("heading", { name: h, exact: true }).waitFor();
      }
      for (const s of help.start) await page.getByText(s, { exact: true }).waitFor();
      const top = readmeNotes[app].changelog[0];
      await page.locator("#new").getByText(`v${top.version}`, { exact: true }).waitFor();
      await page.locator("#faq").getByText(help.faq[0].q).click();
      await page.locator("#faq").getByText(help.faq[0].a).waitFor();
      await page.locator("#faq").getByText("My demo data is gone").waitFor();
      if ((await page.getByRole("table", { name: "Keyboard shortcuts list" }).locator("tr").count()) < 6) throw new Error("shortcuts");
    });

    await step("demo feedback: too short refused, then saved anonymously", async () => {
      const form = page.getByRole("form", { name: "Send feedback" });
      await form.getByLabel("An idea").check();
      await form.getByLabel("Your message").fill("hey");
      await form.getByLabel("Your message").evaluate((t) => t.removeAttribute("minlength")); // test the server check
      await form.getByRole("button", { name: "Send feedback" }).click();
      await page.getByRole("alert").getByText("Please write a few words.").waitFor();
      // An error keeps what was typed and chosen (React 19 would otherwise reset the form).
      if (!(await form.getByLabel("An idea").isChecked()) || (await form.getByLabel("Your message").inputValue()) !== "hey") throw new Error("form was reset after an error");
      await form.getByLabel("Your message").fill(`${marker} — the search box could remember my last filter`);
      await form.getByRole("button", { name: "Send feedback" }).click();
      await page.getByRole("status").getByText("your feedback was sent").waitFor();
      const [row] = await db`select kind, user_id, workspace_id from core_feedback where message like ${marker + "%"}`;
      if (!row || row.kind !== "idea" || row.user_id !== null || row.workspace_id !== null) throw new Error(`stored as ${JSON.stringify(row)}`);
      if ((await form.getByLabel("Your message").inputValue()) !== "") throw new Error("form not cleared");
      if (await page.getByRole("list", { name: "Your feedback" }).count()) throw new Error("demo shows a feedback list");
    });

    await step("command centre has Help; phone layout has no sideways scroll", async () => {
      await page.keyboard.press("Control+k");
      await page.getByRole("dialog", { name: "Command centre" }).getByRole("option", { name: "Help and feedback" }).waitFor();
      await page.keyboard.press("Escape");
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
      await m.goto(`${base}/app/help`, { waitUntil: "networkidle" });
      if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("sideways scroll");
      await m.context().close();
    });

    await step("real account: own feedback listed, exported, deleted with the account", async () => {
      await ctx.clearCookies();
      const email = `g2b-${app}-${Date.now()}@example.com`;
      await page.goto(`${base}/signup`, { waitUntil: "networkidle" });
      await page.getByLabel("Your name").fill("Hana Help");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill("correct-horse-42");
      await page.getByRole("button", { name: "Create account" }).click();
      await page.waitForURL(/\/app/, { timeout: 60000 });
      await page.goto(`${base}/app/help`, { waitUntil: "networkidle" });
      const form = page.getByRole("form", { name: "Send feedback" });
      await form.getByLabel("Your message").fill(`${marker} real: export works well`);
      await form.getByLabel("Something I liked").check();
      await form.getByRole("button", { name: "Send feedback" }).click();
      await page.getByRole("list", { name: "Your feedback" }).getByText(`${marker} real`).waitFor();
      const [dl] = await Promise.all([page.waitForEvent("download"), page.goto(`${base}/app/account`).then(() => page.getByRole("link", { name: "Download my data" }).click())]);
      const data = JSON.parse(await readFile(await dl.path(), "utf8"));
      if (!data.feedback?.some((f) => f.message.startsWith(`${marker} real`) && f.kind === "praise")) throw new Error("feedback missing from the export");
      await page.getByLabel("Type DELETE to confirm").fill("DELETE");
      await page.getByRole("button", { name: /Delete my account/ }).click();
      await page.waitForURL((u) => !u.pathname.startsWith("/app"), { timeout: 60000 });
      const left = await db`select count(*)::int as n from core_feedback where message like ${marker + " real%"}`;
      if (left[0].n !== 0) throw new Error("feedback survived account deletion");
    });

    await step("no browser errors", async () => {
      if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
    });
  } catch (e) {
    failed++;
    console.log(`  ✗ setup: ${e.message.split("\n")[0]}`);
  } finally {
    await db`delete from core_feedback where message like ${marker + "%"}`.catch(() => {});
    await ctx.close();
    await db.end();
  }
}
await browser.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
