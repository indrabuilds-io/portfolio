// Thumbs up/down on AI output + the owner's AI usage card (G2c), per app, in a fresh demo (no Claude key: built-in mode).
// Usage: node scripts/e2e-ai.mjs [app ...]   (the app servers must be running via scripts/dev.mjs)
// Each app lists how to reach its AI outputs (FLOWS); every output must show the thumbs, remember the choice after a
// reload, clear on a second click, and show up in the owner's AI usage card and in the database as "built-in".
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };

/** For each app: steps that open one AI output and return the locator of its rating group. */
const FLOWS = {
  docudesk: [
    { feature: "insights", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.locator('main a[href^="/app/doc/"]').first().click();
      await page.waitForURL(/\/app\/doc\//);
      const panel = page.getByRole("region", { name: "Document insights" });
      await panel.getByRole("button", { name: /Summarize & extract facts|Refresh/ }).click();
      await panel.getByText("Built-in", { exact: true }).waitFor({ timeout: 30000 });
      return panel;
    } },
    { feature: "ask_answer", reload: false, open: async (page, base) => {
      await page.goto(`${base}/app/ask`, { waitUntil: "networkidle" });
      await page.locator("main form textarea, main form input[type=text], main form input:not([type])").first().fill("What is the notice period?");
      await page.keyboard.press("Enter");
      await page.getByText("From your documents").first().waitFor({ timeout: 30000 });
      return page.locator(".bubble-a").last();
    } },
  ],
  helpdesk: [
    { feature: "ticket_insights", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.locator('main a[href^="/app/t/"]').first().click();
      await page.waitForURL(/\/app\/t\/\d+/);
      await page.waitForLoadState("networkidle");
      return page.getByRole("region", { name: "Ticket insights" });
    } },
    { feature: "reply_draft", reload: false, open: async (page) => {
      await page.getByRole("button", { name: "Draft reply" }).click();
      await page.locator(".draft-info").waitFor({ timeout: 30000 });
      return page.locator(".draft-info").locator("xpath=..");
    } },
  ],
  teamboard: [
    { feature: "project_summary", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      const href = await page.locator('main a[href^="/app/p/"]').first().getAttribute("href");
      await page.goto(`${base}${href.split("?")[0]}/report`, { waitUntil: "networkidle" });
      return page.locator(".summary-text").locator("xpath=..");
    } },
    { feature: "task_drafts", reload: false, open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      // The first link can be the "next best action" card (?task=… opens a drawer over the board): open the board itself.
      const href = await page.locator('main a[href^="/app/p/"]').first().getAttribute("href");
      await page.goto(`${base}${href.split("?")[0]}`, { waitUntil: "networkidle" });
      await page.locator("summary", { hasText: "Draft tasks" }).click();
      await page.getByLabel("Describe the work in a sentence").fill("Book the venue by Friday and send invitations next week");
      await page.locator(".draft-pop").getByRole("button", { name: "Draft tasks" }).click();
      const box = page.locator(".draft-pop");
      await box.getByRole("group", { name: "Drafted tasks" }).waitFor({ timeout: 30000 });
      return box;
    } },
  ],
  bugboard: [
    { feature: "report_check", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.locator('main a[href^="/app/b/"]').first().click();
      await page.waitForURL(/\/app\/b\//);
      await page.waitForLoadState("networkidle");
      return page.getByRole("region", { name: "Report check" });
    } },
    { feature: "triage", open: async (page) => {
      await page.reload({ waitUntil: "networkidle" });
      const panel = page.getByRole("region", { name: "AI triage" });
      await panel.getByRole("button", { name: /Suggest priority & find duplicates|Run again/ }).click();
      await panel.getByText("Built-in", { exact: true }).waitFor({ timeout: 30000 });
      return panel;
    } },
  ],
  formforge: [
    { feature: "form_draft", open: async (page, base) => {
      if (!/\?made=/.test(page.url())) {
        await page.goto(`${base}/app`, { waitUntil: "networkidle" });
        await page.locator("summary", { hasText: "New form" }).click();
        await page.getByRole("textbox", { name: "Describe your form" }).fill("A volunteer sign-up asking for name, email and T-shirt size");
        await page.getByRole("button", { name: "Draft the form" }).click();
        await page.waitForURL(/made=/, { timeout: 30000 });
      } else await page.reload({ waitUntil: "networkidle" });
      return page.locator("main");
    } },
    { feature: "answer_summary", reload: false, open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Customer feedback" }).first().click();
      await page.waitForURL(/\/app\/f\//);
      await page.goto(`${page.url().split("?")[0]}?tab=analytics`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Summarize answers to/ }).first().click();
      const box = page.getByRole("status", { name: /^Summary of/ }).first();
      await box.waitFor({ timeout: 30000 });
      return box;
    } },
    { feature: "wording", reload: false, open: async (page, base, db) => {
      // Give the first question a shouting label so the built-in check has something to suggest.
      const id = page.url().split("?")[0].split("/").pop();
      await db`update ff_forms set fields = jsonb_set(fields::jsonb, '{0,label}', '"PLEASE TELL US WHAT YOU THINK"') where id = ${id}`;
      await page.goto(page.url().split("?")[0], { waitUntil: "networkidle" });
      const buttons = page.getByRole("button", { name: /^Suggest better wording for question/ });
      for (let i = 0; i < (await buttons.count()); i++) {
        await buttons.nth(i).click();
        const box = page.getByRole("status", { name: /^Wording suggestion for question/ }).last();
        await box.waitFor();
        if (await box.getByRole("group", { name: /Rate this/ }).count()) return box;
        await box.getByRole("button", { name: "Close" }).click();
      }
      throw new Error("no question had a wording suggestion");
    } },
  ],
  clientspace: [
    { feature: "activity_summary", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      const href = await page.locator('main a[href^="/app/c/"]').first().getAttribute("href");
      await page.goto(`${base}${href}`, { waitUntil: "networkidle" });
      const card = page.getByRole("region", { name: "Activity summary" });
      if (!(await card.count())) {
        await page.getByRole("link", { name: "Activity", exact: true }).first().click();
        await page.waitForLoadState("networkidle");
      }
      return page.getByRole("region", { name: "Activity summary" });
    } },
  ],
  bookflow: [
    { feature: "day_summary", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      return page.getByRole("region", { name: "Today" });
    } },
  ],
  dataclean: [
    { feature: "clean_assist", open: async (page, base) => {
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      const href = await page.locator('main a[href^="/app/d/"]').first().getAttribute("href");
      await page.goto(`${base}${href.split("?")[0]}?ask=${encodeURIComponent("remove duplicate rows")}`, { waitUntil: "networkidle" });
      return page.getByRole("region", { name: "Preview" });
    } },
  ],
  invoiceflow: [
    { feature: "reminder_draft", reload: false, open: async (page, base) => {
      await page.goto(`${base}/app/reminders`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Review and send" }).first().click();
      await page.waitForURL(/\/app\/invoices\//);
      const form = page.getByRole("form", { name: /^Reminder:/ }).first();
      await form.waitFor();
      return form;
    } },
  ],
};

const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => FLOWS[a] && (!only.length || only.includes(a)));
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let failed = 0;
for (const [app, port] of apps) {
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `ai-fail-${app}.png`), fullPage: true }).catch(() => {}); }
  };
  console.log(app);
  try {
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    const [ws] = await db`select id from core_workspaces where app = ${app} and is_demo order by created_at desc limit 1`;
    let up = 0, down = 0;
    for (const [i, f] of FLOWS[app].entries()) {
      const vote = i % 2 ? "Not helpful" : "Helpful";
      await step(`${f.feature}: thumbs shown, saved as built-in${f.reload === false ? "" : ", kept after reload, second click clears"}`, async () => {
        let box = await f.open(page, base, db);
        const group = box.getByRole("group", { name: /Rate this (AI|built-in) suggestion/ });
        await group.getByRole("button", { name: vote, exact: true }).click();
        await group.getByText("Thanks for the feedback.").waitFor();
        const [row] = await db`select source, rating from core_ai_ratings where workspace_id = ${ws.id} and feature = ${f.feature}`;
        if (!row || row.source !== "built-in" || row.rating !== (vote === "Helpful" ? 1 : -1)) throw new Error(`stored ${JSON.stringify(row)}`);
        if (f.reload !== false) {
          box = await f.open(page, base, db);
          const again = box.getByRole("group", { name: /Rate this/ }).getByRole("button", { name: vote, exact: true });
          if ((await again.getAttribute("aria-pressed")) !== "true") throw new Error("rating not shown after reload");
          await again.click();
          await box.getByText("Rating removed.").waitFor();
          const left = await db`select count(*)::int as n from core_ai_ratings where workspace_id = ${ws.id} and feature = ${f.feature}`;
          if (left[0].n !== 0) throw new Error("second click did not clear the rating");
          await box.getByRole("group", { name: /Rate this/ }).getByRole("button", { name: vote, exact: true }).click();
          await box.getByText("Thanks for the feedback.").waitFor();
        }
        if (vote === "Helpful") up++; else down++;
      });
    }

    await step("owner's Account page: AI usage card with ratings, honest about no key", async () => {
      await page.goto(`${base}/app/account`, { waitUntil: "networkidle" });
      const card = page.getByRole("region", { name: "AI usage" });
      await card.getByText("No Claude key is set").waitFor();
      await card.getByText(`${up} 👍 · ${down} 👎`).first().waitFor();
      await card.getByText(`built-in: ${Math.round((up / (up + down)) * 100)}% helpful`).waitFor();
      await card.getByText("$0.00").first().waitFor();
      const t = card.getByRole("table", { name: "AI usage by feature" });
      for (const f of FLOWS[app]) await t.getByText(f.feature.replace(/_/g, " "), { exact: true }).waitFor();
    });

    await step("phone: no sideways scroll on the account page", async () => {
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
      await m.goto(`${base}/app/account`, { waitUntil: "networkidle" });
      if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("sideways scroll");
      await m.context().close();
    });

    await step("no browser errors", async () => {
      if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
    });
  } catch (e) {
    failed++;
    console.log(`  ✗ setup: ${e.message.split("\n")[0]}`);
  } finally {
    await ctx.close();
    await db.end();
  }
}
await browser.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
