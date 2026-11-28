// Notifications + preferences (G2e), per app in a fresh demo:
// - all 11: Preferences save and stick (time zone, a muted kind, start page); a new account lands on its start page
// - 9 apps on the shared module: bell count, list, open → marks read and goes to the screen, mark all
// - real triggers where reachable from outside (TRIGGERS): the event, then the notification, then muting stops it
// Usage: node scripts/e2e-notify.mjs [app ...]   (the app servers must be running via scripts/dev.mjs)
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const PORTS = { docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 };
const OWN = new Set(["helpdesk", "teamboard"]);

/** A real event from outside the app (or the clock). Returns the kind it should produce. `n` makes each run different. */
const TRIGGERS = {
  docudesk: { kind: "share_opened", fire: async ({ db, ws, user, browser, base }) => {
    const [d] = await db`select id from dd_documents where workspace_id = ${ws} and trashed_at is null limit 1`;
    const token = randomBytes(20).toString("hex");
    await db`insert into dd_shares (token, document_id, workspace_id, created_by, expires_at) values (${token}, ${d.id}, ${ws}, ${user}, now() + interval '1 day')`;
    const v = await browser.newPage(); await v.goto(`${base}/s/${token}`, { waitUntil: "networkidle" }); await v.close();
  } },
  invoiceflow: { kind: "invoice_viewed", fire: async ({ db, ws, browser, base }) => {
    const [i] = await db`select id, token from iv_invoices where workspace_id = ${ws} and base = 'sent' and kind = 'invoice' order by viewed_at nulls first limit 1`;
    await db`update iv_invoices set viewed_at = null where id = ${i.id}`; // a sent invoice the client has not opened yet
    const v = await browser.newPage(); await v.goto(`${base}/i/${i.token}`, { waitUntil: "networkidle" }); await v.close();
  } },
  bugboard: { kind: "public_report", fire: async ({ db, ws, browser, base, n }) => {
    const [p] = await db`select report_token from bb_projects where workspace_id = ${ws} limit 1`;
    const v = await browser.newPage();
    await v.goto(`${base}/report/${p.report_token}`, { waitUntil: "networkidle" });
    await v.getByLabel("Your name").fill("Jamie Fox");
    await v.getByLabel("Short summary").fill(`Checkout button freezes (${n})`);
    await v.getByLabel("What happened?").fill("The page stops responding after pressing Pay.");
    await v.getByRole("button", { name: "Send report" }).click();
    await v.getByText("was received").waitFor();
    await v.close();
  } },
  clientspace: { kind: "client_decision", fire: async ({ db, ws, browser, base }) => {
    const [c] = await db`select c.portal_token, a.title from cs_approvals a join cs_clients c on c.id = a.client_id
      where a.workspace_id = ${ws} and a.status = 'pending' and (c.portal_expires_at is null or c.portal_expires_at > now()) limit 1`;
    if (!c) throw new Error("no pending approval in the demo");
    const v = await browser.newPage();
    await v.goto(`${base}/portal/${c.portal_token}`, { waitUntil: "networkidle" });
    const item = v.getByRole("article", { name: c.title });
    await item.getByRole("button", { name: "Approve" }).click();
    await item.waitFor({ state: "detached" }); // the approval is saved once it leaves the list
    await v.close();
  } },
  outreachos: { kind: "reminder_due", fire: async ({ db, ws, page, base, n }) => {
    await db`insert into oo_reminders (workspace_id, text, due_date) values (${ws}, ${`Email the recruiter (${n})`}, current_date)`;
    await page.goto(`${base}/app`, { waitUntil: "networkidle" }); // checked when the app opens
  } },
};

const only = process.argv.slice(2);
const apps = Object.entries(PORTS).filter(([a]) => !only.length || only.includes(a));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..");
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let failed = 0;
for (const [app, port] of apps) {
  const base = `http://localhost:${port}`;
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${port + 1000}/postgres`, { max: 1, onnotice: () => {} });
  const { nav, notificationKinds } = await import(`file://${path.join(root, "apps", app, "lib", "brand.ts")}`);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), `notify-fail-${app}.png`), fullPage: true }).catch(() => {}); }
  };
  const bell = () => page.locator(".side").getByRole("link", { name: /^Notifications/ });
  console.log(app);
  try {
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
    const [ws] = await db`select w.id, m.user_id from core_workspaces w join core_members m on m.workspace_id = w.id and m.role = 'owner'
      where w.app = ${app} and w.is_demo order by w.created_at desc limit 1`;
    const start = nav.find((x) => x.href !== "/app") ?? null; // apps with one screen have no start-page choice
    const muteKind = TRIGGERS[app]?.kind ?? notificationKinds[0].key;
    const muteLabel = notificationKinds.find((k) => k.key === muteKind).label;

    if (!OWN.has(app)) await step("bell, list, open marks read and goes to the screen, mark all", async () => {
      const add = (body) => db`insert into core_notifications (app, workspace_id, user_id, kind, body, href) values (${app}, ${ws.id}, ${ws.user_id}, ${notificationKinds[0].key}, ${body}, '/app/help')`;
      await page.goto(`${base}/app`, { waitUntil: "networkidle" }); // apps may add their own first (e.g. due follow-ups)
      await db`update core_notifications set read_at = now() where user_id = ${ws.user_id} and workspace_id = ${ws.id}`;
      await add("Test: first"); await add("Test: second");
      await page.goto(`${base}/app`, { waitUntil: "networkidle" });
      await page.locator(".side").getByRole("link", { name: "Notifications, 2 unread" }).waitFor();
      await bell().click();
      await page.waitForURL(/\/app\/notifications$/);
      await page.getByRole("button", { name: /^Unread: Test: first/ }).click();
      await page.waitForURL(/\/app\/help$/);
      await page.locator(".side").getByRole("link", { name: "Notifications, 1 unread" }).waitFor();
      await page.goto(`${base}/app/notifications`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Mark all as read" }).click();
      await page.getByRole("button", { name: "Test: second", exact: true }).waitFor();
      if (await page.getByRole("button", { name: /^Unread:/ }).count()) throw new Error("still unread after Mark all");
      await page.locator(".side").getByRole("link", { name: "Notifications", exact: true }).waitFor();
    });

    const t = TRIGGERS[app];
    if (t) await step(`real trigger: ${t.kind} arrives, and stops once muted`, async () => {
      const count = async () => (await db`select count(*)::int as n from core_notifications where user_id = ${ws.user_id} and workspace_id = ${ws.id} and kind = ${t.kind}`)[0].n;
      const before = await count();
      await t.fire({ db, ws: ws.id, user: ws.user_id, browser, base, page, n: 1 });
      if ((await count()) !== before + 1) throw new Error(`expected a new ${t.kind} notification`);
      await page.goto(`${base}/app/notifications`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Unread:/ }).first().waitFor();
      await db`update core_notifications set read_at = now() where user_id = ${ws.user_id} and workspace_id = ${ws.id}`; // so dedupe cannot hide the next one
      await db`insert into core_prefs (user_id, app, muted) values (${ws.user_id}, ${app}, ${[t.kind]}) on conflict (user_id, app) do update set muted = excluded.muted`;
      const muted = await count();
      await t.fire({ db, ws: ws.id, user: ws.user_id, browser, base, page, n: 2 });
      if ((await count()) !== muted) throw new Error("a muted kind still arrived");
      await db`delete from core_prefs where user_id = ${ws.user_id} and app = ${app}`;
    });

    await step("Preferences: time zone, a muted kind and start page save and stick", async () => {
      await page.goto(`${base}/app/account`, { waitUntil: "networkidle" });
      const p = page.getByRole("region", { name: "Preferences" });
      await p.getByLabel("Time zone").selectOption("Europe/London");
      await p.getByLabel(muteLabel).uncheck();
      if (start) await p.getByLabel("Start page").selectOption(start.href);
      else if (await p.getByLabel("Start page").count()) throw new Error("start page offered with nothing to choose");
      await p.getByRole("button", { name: "Save preferences" }).click();
      await p.getByText("Preferences saved.").waitFor();
      const [row] = await db`select time_zone, muted, start_page from core_prefs where user_id = ${ws.user_id} and app = ${app}`;
      if (row?.time_zone !== "Europe/London" || row.muted.join() !== muteKind || row.start_page !== (start?.href ?? null)) throw new Error(`stored ${JSON.stringify(row)}`);
      await page.reload({ waitUntil: "networkidle" });
      if ((await p.getByLabel("Time zone").inputValue()) !== "Europe/London") throw new Error("time zone not kept");
      if (await p.getByLabel(muteLabel).isChecked()) throw new Error("muted kind shows as on");
      if (start && (await p.getByLabel("Start page").inputValue()) !== start.href) throw new Error("start page not kept");
    });

    await step("a new account signs in to its chosen start page; activity times use its time zone", async () => {
      const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const q = await c2.newPage();
      const email = `g2e-${app}-${Date.now()}@example.com`;
      await q.goto(`${base}/signup`, { waitUntil: "networkidle" });
      await q.getByLabel("Your name").fill("Pat Prefs");
      await q.getByLabel("Email").fill(email);
      await q.getByLabel("Password").fill("correct-horse-42");
      await q.getByRole("button", { name: "Create account" }).click();
      await q.waitForURL(/\/app/, { timeout: 60000 });
      await q.goto(`${base}/app/account`, { waitUntil: "networkidle" });
      const p = q.getByRole("region", { name: "Preferences" });
      await p.getByLabel("Time zone").selectOption("Europe/London");
      if (start) await p.getByLabel("Start page").selectOption(start.href);
      await p.getByRole("button", { name: "Save preferences" }).click();
      await p.getByText("Preferences saved.").waitFor();
      await q.reload({ waitUntil: "networkidle" });
      await q.getByRole("region", { name: "Account activity" }).getByText(/London$/).first().waitFor();
      await q.getByRole("button", { name: "Sign out" }).last().click();
      await q.waitForURL((u) => !u.pathname.startsWith("/app"));
      await q.goto(`${base}/login`, { waitUntil: "networkidle" });
      await q.getByLabel("Email").fill(email);
      await q.getByLabel("Password").fill("correct-horse-42");
      await q.getByRole("button", { name: "Sign in" }).click();
      await q.waitForURL((u) => u.pathname === (start?.href ?? "/app"), { timeout: 60000 });
      await c2.close();
    });

    await step("phone: no sideways scroll on account and notifications", async () => {
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() })).newPage();
      for (const u of ["/app/account", ...(OWN.has(app) ? [] : ["/app/notifications"])]) {
        await m.goto(`${base}${u}`, { waitUntil: "networkidle" });
        if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`sideways scroll on ${u}`);
      }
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
