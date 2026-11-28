// InvoiceFlow end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9808";
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, "..", ".shots");
mkdirSync(shots, { recursive: true });
function localChrome() {
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(dir)) return undefined;
  const build = readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
  return build && path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}

const errors = [];
const browser = await chromium.launch({ executablePath: localChrome() });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

let current = page;
const shot = (name, p = current) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
const step = async (name, fn) => {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n ", e.message.split("\n")[0]);
    await shot(`fail-${name.replace(/\W+/g, "-")}.png`).catch(() => {});
    process.exitCode = 1;
  }
};
const see = (t, p = page) => p.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
let publicUrl = "";

await step("landing page", async () => {
  await page.goto(base);
  await see("Send the invoice.");
  await shot("landing.png");
});

await step("demo opens the overview", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Outstanding");
  await see("Chase these");
  await shot("overview.png");
});

await step("invoice list filters", async () => {
  await page.goto(`${base}/app/invoices`);
  await see("INV-0001");
  await page.getByRole("link", { name: "Overdue", exact: true }).click();
  await page.waitForURL(/show=overdue/);
  if ((await page.locator("td .badge", { hasText: /^\s*Paid$/ }).count()) > 0) throw new Error("paid invoice in overdue list");
  if ((await page.locator("td .badge", { hasText: "Overdue" }).count()) === 0) throw new Error("no overdue invoices listed");
});

await step("create an invoice: live totals, then save", async () => {
  await page.goto(`${base}/app/invoices`);
  await page.getByRole("button", { name: "New invoice" }).click();
  await page.waitForURL(/\/app\/invoices\/[0-9a-f-]{36}$/);
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "Peak Fitness" });
  await page.getByLabel("Line 1 description").fill("Coaching app design");
  await page.getByLabel("Line 1 quantity").fill("12.5");
  await page.getByLabel("Line 1 price").fill("80");
  await page.getByLabel("Line 1 tax").fill("10");
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByLabel("Line 2 description").fill("Icon set");
  await page.getByLabel("Line 2 price").fill("249.99");
  // 12.5 × 80 = 1000.00 + 10% = 100.00, plus 249.99 → 1349.99
  const total = await page.getByLabel("Invoice total").innerText();
  if (total !== "$1,349.99") throw new Error(`live total ${total}`);
  await page.getByRole("button", { name: "Save draft" }).click();
  await see("Saved");
  await shot("editor.png");
});

await step("bad line is refused by the server", async () => {
  await page.getByLabel("Line 2 price").fill("12.345");
  await page.getByRole("button", { name: "Save draft" }).click();
  await see("Line 2: price must be a number");
  await page.getByLabel("Line 2 price").fill("249.99");
  await page.getByRole("button", { name: "Save draft" }).click();
  await see("Saved");
});

await step("send, share link, client sees it", async () => {
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await see("Share with the client");
  publicUrl = await page.getByLabel("Client invoice link").inputValue();
  const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  current = c;
  await c.goto(publicUrl);
  await see("Amount due", c);
  await see("$1,349.99", c);
  await see("Coaching app design", c);
  await shot("public.png", c);
  const pdf = await c.request.get(new URL(await c.getByRole("link", { name: "Download PDF" }).getAttribute("href"), base).toString());
  const body = (await pdf.body()).toString("latin1");
  if (pdf.headers()["content-type"] !== "application/pdf" || !body.startsWith("%PDF") || !body.includes("$1,349.99")) throw new Error("bad public PDF");
  current = page;
  await c.close();
  await page.reload();
  await see("Client opened it");
});

await step("sent invoices are locked", async () => {
  if (await page.getByRole("button", { name: "Save draft" }).count()) throw new Error("editor still shown on a sent invoice");
});

await step("payments: part, too much refused, then paid", async () => {
  await page.getByLabel(/^Amount/).fill("500");
  await page.getByRole("button", { name: "Record payment" }).click();
  await see("$500.00 of $1,349.99");
  await page.getByLabel(/^Amount/).fill("9999");
  await page.getByRole("button", { name: "Record payment" }).click();
  await see("That is more than the $849.99 still owed.");
  await page.getByLabel(/^Amount/).fill("849.99");
  await page.getByRole("button", { name: "Record payment" }).click();
  await see("Paid in full");
});

await step("PDF download for the business", async () => {
  const id = page.url().split("/invoices/")[1];
  const res = await page.request.get(`${base}/api/pdf/${id}`);
  const body = (await res.body()).toString("latin1");
  if (!body.startsWith("%PDF") || !body.includes("PAID")) throw new Error("PDF missing PAID mark");
  const anon = await (await browser.newContext()).request.get(`${base}/api/pdf/${id}`);
  if (anon.status() !== 401) throw new Error(`PDF without sign-in returned ${anon.status()}`);
});

await step("drafts are never public", async () => {
  await page.goto(`${base}/app/invoices?show=draft`);
  await page.locator("a.strong-link").first().click();
  const res = await page.request.get(`${base}/i/${"x".repeat(24)}`);
  if (res.status() !== 404) throw new Error(`bad token returned ${res.status()}`);
});

await step("expenses: add one", async () => {
  await page.goto(`${base}/app/expenses`);
  await page.getByLabel("Amount").fill("64.20");
  await page.getByLabel("Paid to").fill("Print shop");
  await page.getByLabel("Category").selectOption("Other");
  await page.getByRole("button", { name: "Add expense" }).click();
  await see("Expense added");
  await see("Print shop");
});

await step("clients and settings", async () => {
  await page.goto(`${base}/app/clients`);
  await page.getByLabel("Company or person").fill("Harbour Café");
  await page.getByLabel("Billing email").fill("olivia@harbourcafe.au");
  await page.getByRole("button", { name: "Add client" }).click();
  await see("Harbour Café");
  await page.goto(`${base}/app/settings`);
  await page.getByLabel("Currency code").fill("XYZ");
  await page.getByRole("button", { name: "Save settings" }).click();
  await see("That currency code is not recognised");
});

await step("reminders: ready to send, highest risk first", async () => {
  await page.goto(`${base}/app/reminders`);
  await page.getByRole("link", { name: /Reminders/ }).getByLabel("4 new").waitFor();
  const rows = page.getByRole("region", { name: "Ready to send" }).locator("tbody tr");
  if ((await rows.count()) !== 4) throw new Error(`expected 4 ready reminders (3 + the overdue euro invoice), got ${await rows.count()}`);
  const first = rows.first();
  await first.getByText("INV-0010").waitFor();
  await first.getByText("Second reminder").waitFor();
  await first.getByText("High risk").waitFor();
  await shot("reminders.png");
});

await step("payment tracker: timeline, schedule, risk, drafted reminder sent by a person", async () => {
  await page.getByRole("region", { name: "Ready to send" }).locator("tbody tr").first().getByRole("link", { name: "Review and send" }).click();
  await page.getByRole("region", { name: "Payment tracker" }).waitFor();
  const tl = page.getByRole("list", { name: "Timeline" });
  await tl.getByText("Peak Fitness").or(tl.getByText("Client opened the invoice")).first().waitFor();
  await tl.getByText(/^Reminder sent: First reminder/).waitFor();
  await tl.getByText("Next: send the “Second reminder” reminder").waitFor();
  const risk = page.getByRole("region", { name: "Payment risk" });
  // Peak paid INV-0005 16 days late; the invoice made earlier in this test was paid early, so the average is now 1 day.
  await risk.getByText("Usually pays 1 day late").waitFor();
  await risk.getByText("Paid 1 of 2 invoices late").waitFor();
  await risk.getByText("21 days overdue").waitFor();
  const card = page.getByRole("region", { name: "Reminder to send" });
  const subject = await card.getByLabel("Subject").inputValue();
  if (subject !== "Second reminder: INV-0010 (21 days overdue)") throw new Error(`subject: ${subject}`);
  const body = await card.getByLabel("Message").inputValue();
  if (!body.includes("Hi Peak Fitness,") || !/\/i\/[A-Za-z0-9_-]{20,}/.test(body)) throw new Error("draft body missing name or link");
  await card.getByLabel("Subject").fill("Second reminder: INV-0010, could you check?");
  const href = await card.getByRole("link", { name: "Open in email app" }).getAttribute("href");
  if (!href.startsWith("mailto:noah@peakfit.com?subject=Second%20reminder%3A%20INV-0010%2C%20could%20you%20check%3F")) throw new Error(`mailto: ${href}`);
  await shot("tracker.png");
  await card.getByRole("button", { name: "I sent it" }).click();
  await card.waitFor({ state: "detached" });
  const sched = page.getByRole("group", { name: "Reminder schedule" });
  await sched.locator("li", { hasText: "Second reminder" }).getByText("Sent", { exact: true }).waitFor();
  await sched.locator("li", { hasText: "Final notice" }).getByText("Planned").waitFor();
  await sched.locator("li", { hasText: "Second reminder" }).getByText(/What was sent/).click();
  await sched.getByText("Second reminder: INV-0010, could you check?").waitFor();
  await page.getByRole("link", { name: /Reminders/ }).getByLabel("3 new").waitFor(); // 4 ready (incl. the euro invoice) − 1 sent
});

await step("skip a reminder", async () => {
  await page.goto(`${base}/app/reminders`);
  await page.getByRole("region", { name: "Ready to send" }).locator("tr", { hasText: "Verde Café" }).getByRole("link", { name: "Review and send" }).click();
  await page.getByRole("region", { name: "Payment risk" }).getByText("Has not opened the invoice").waitFor();
  await page.getByRole("region", { name: "Reminder to send" }).getByRole("button", { name: "Skip" }).click();
  await page.getByRole("group", { name: "Reminder schedule" }).locator("li", { hasText: "First reminder" }).getByText("Skipped").waitFor();
});

await step("activity log records what people did", async () => {
  await page.goto(`${base}/app/activity`);
  await see("Sent the “Second reminder” reminder for INV-0010");
  await see("Skipped the “First reminder” reminder for");
  await see("Peak Fitness opened INV-0017");
  await see(": now paid in full");
  await see("Added client Harbour Café");
  await shot("activity.png");
});

await step("client payment history", async () => {
  await page.goto(`${base}/app/clients`);
  await page.getByRole("link", { name: "Peak Fitness" }).click();
  await page.waitForURL(/\/app\/clients\/[0-9a-f-]{36}$/);
  const inv = page.getByRole("region", { name: "Invoices" });
  await inv.locator("tr", { hasText: "INV-0005" }).getByText("16 days late").waitFor();
  await inv.locator("tr", { hasText: "INV-0010" }).getByText("High risk").waitFor();
  await page.getByRole("group", { name: "Payment summary" }).getByText(/% on time/).waitFor();
  await page.getByRole("region", { name: "Payments" }).getByText("INV-0017").first().waitFor();
  await shot("client.png");
});

await step("estimate: send, client accepts from the link, turn into an invoice", async () => {
  await page.goto(`${base}/app/estimates`);
  await page.getByRole("button", { name: "New estimate" }).click();
  await page.waitForURL(/\/app\/invoices\/[0-9a-f-]{36}$/);
  await see("EST-0006");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "Nordic Med AB" });
  await page.getByLabel("Line 1 description").fill("Data migration");
  await page.getByLabel("Line 1 price").fill("1200");
  await page.getByLabel("Valid until").waitFor();
  await page.getByRole("button", { name: "Save draft" }).click();
  await see("Saved");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await see("Client's answer");
  const link = await page.getByLabel("Client invoice link").inputValue();
  const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  current = c;
  await c.goto(link);
  await see("ESTIMATE", c);
  await c.getByRole("button", { name: "Accept estimate" }).click();
  await see("Accepted. Thank you!", c);
  await shot("estimate-public.png", c);
  current = page;
  await c.close();
  await page.reload();
  await page.locator(".badge", { hasText: "Accepted" }).first().waitFor();
  await page.getByRole("button", { name: "Turn into an invoice" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("From estimate"));
  await see("INV-0018");
  if ((await page.getByLabel("Line 1 description").inputValue()) !== "Data migration") throw new Error("lines not copied");
  await page.getByRole("link", { name: "EST-0006" }).waitFor();
});

await step("estimates list shows every state", async () => {
  await page.goto(`${base}/app/estimates`);
  for (const [num, label] of [["EST-0001", "Invoiced"], ["EST-0002", "Sent"], ["EST-0003", "Declined"], ["EST-0004", "Expired"], ["EST-0005", "Draft"], ["EST-0006", "Invoiced"]]) {
    await page.locator("tr", { hasText: num }).locator(".badge", { hasText: label }).waitFor();
  }
  await shot("estimates.png");
});

await step("credit note: refused above what is owed, then reduces the balance", async () => {
  await page.goto(`${base}/app/invoices`);
  await page.getByRole("link", { name: "INV-0011" }).click();
  await page.getByRole("region", { name: "Payments" }).getByRole("button", { name: "Issue a credit note" }).click();
  await see("CN-0002");
  if ((await page.getByLabel("Line 1 price").inputValue()) !== "555.00") throw new Error("credit not prefilled with the amount owed");
  await page.getByLabel("Line 1 price").fill("600");
  await page.getByRole("button", { name: "Save draft" }).click();
  await see("Saved");
  await page.getByRole("button", { name: "Issue credit note" }).click();
  await see("at most the 555.00 still owed");
  await page.getByLabel("Line 1 price").fill("55");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("Saved").first().waitFor();
  await page.getByRole("button", { name: "Issue credit note" }).click();
  await see("CREDIT NOTE");
  await page.getByRole("link", { name: "INV-0011" }).click();
  const pay = page.getByRole("region", { name: "Payments" });
  await pay.getByText("CN-0002").waitFor();
  await pay.getByText("$500.00").first().waitFor();
  await page.getByRole("list", { name: "Timeline" }).getByText("Credit note CN-0002: −$55.00").waitFor();
  await shot("credit.png");
});

await step("recurring: make one, create the next draft now", async () => {
  await page.goto(`${base}/app/invoices`);
  await page.getByRole("link", { name: "INV-0017" }).click();
  const rec = page.getByRole("region", { name: "Recurring" });
  await rec.getByRole("button", { name: "Make recurring" }).click();
  await rec.getByText(/^Every month, next draft on/).waitFor();
  await page.goto(`${base}/app/recurring`);
  const row = page.locator("tr", { hasText: "INV-0017" });
  await row.getByRole("button", { name: "Create now" }).click();
  await row.getByText("last INV-0019").waitFor();
  await shot("recurring.png");
  await page.goto(`${base}/app/invoices?show=draft`);
  await page.getByRole("link", { name: "INV-0019" }).click();
  if ((await page.getByLabel("Line 1 description").inputValue()) !== "Coaching app design") throw new Error("recurring draft has wrong lines");
  await see("This draft was made by a recurring invoice.");
});

await step("expenses: category suggested from history or the name, never overriding a choice", async () => {
  await page.goto(`${base}/app/expenses`);
  await page.getByLabel("Paid to").fill("Figma");
  await see("You filed Figma under Software 5 times before");
  if ((await page.getByLabel("Category").inputValue()) !== "Software") throw new Error("Figma not suggested as Software");
  await page.getByLabel("Paid to").fill("Uber to the airport");
  await see("Looks like travel from the name");
  if ((await page.getByLabel("Category").inputValue()) !== "Travel") throw new Error("Uber not suggested as Travel");
  await page.getByLabel("Category").selectOption("Meals");
  await page.getByLabel("Paid to").fill("Figma");
  await see("Suggested Software:");
  if ((await page.getByLabel("Category").inputValue()) !== "Meals") throw new Error("suggestion overrode the person's choice");
  await shot("expense-suggest.png");
});

await step("signed-out visitor cannot open the app", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app/invoices`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  current = m;
  await m.goto(publicUrl);
  await see("Coaching app design", m);
  await shot("mobile.png", m);
  current = page;
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
