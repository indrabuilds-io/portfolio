// HelpDesk Lite end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
// Run against a freshly started server: the public form allows 5 sends per 10 minutes per IP,
// so back-to-back runs hit that limit on purpose.
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9802";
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

const shot = (name, p = page) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
const step = async (name, fn) => {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n ", e.message.split("\n")[0]);
    await shot(`fail-${name.replace(/\W+/g, "-")}.png`);
    process.exitCode = 1;
  }
};
const see = (t, p = page) => p.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });

let statusUrl = "";

await step("landing page", async () => {
  await page.goto(base);
  await see("Answer every customer");
  await shot("landing.png");
});

await step("demo opens the inbox", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Can't log in after password reset");
  await see("overdue");
  await shot("inbox.png");
});

await step("views and search", async () => {
  await page.getByRole("navigation", { name: "Views" }).getByRole("link", { name: /Unassigned/ }).click();
  await page.waitForURL(/view=unassigned/);
  await see("Integration with Google Calendar");
  await page.getByRole("searchbox", { name: "Search tickets" }).fill("refund");
  await page.keyboard.press("Enter");
  await page.waitForURL(/q=refund/);
  await page.getByRole("navigation", { name: "Views" }).getByRole("link", { name: /All tickets/ }).click();
  await page.waitForURL(/view=all/);
  await see("Charged twice for the annual plan");
});

await step("reply with a saved reply and set pending", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Can't log in after password reset/ }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  await page.getByLabel("Insert a saved reply").selectOption({ label: "Thanks, looking into it" });
  const text = await page.getByLabel("Reply", { exact: true }).inputValue();
  if (!text.startsWith("Hi Hannah")) throw new Error(`saved reply not filled: ${text.slice(0, 30)}`);
  await page.getByRole("button", { name: "Send" }).click();
  await see("changed status to pending");
  if ((await page.getByLabel("Reply", { exact: true }).inputValue()) !== "") throw new Error("reply box not cleared");
  await shot("ticket.png");
});

await step("Draft reply (built-in mode) fills the reply box for review", async () => {
  const back = page.url(); // the next steps continue on this ticket
  await page.goto(`${base}/app?q=charged`);
  await page.getByRole("link", { name: /Charged twice for the annual plan/ }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  await page.getByRole("button", { name: "Draft reply" }).click();
  await see("Check it before sending.");
  await see("Built-in");
  await see("no AI key set");
  const text = await page.getByLabel("Reply", { exact: true }).inputValue();
  if (!text.startsWith("Hi David")) throw new Error(`draft not filled: ${text.slice(0, 40)}`);
  if (text.includes("processed the refund")) throw new Error("built-in draft claimed the refund was made");
  await shot("draft.png");
  await page.goto(back);
});

await step("internal note stays internal", async () => {
  await page.getByRole("tab", { name: "Internal note" }).click();
  await page.getByLabel("Internal note").fill("Checked the auth logs: lockout after 5 tries.");
  await page.getByRole("button", { name: "Add note" }).click();
  await see("Checked the auth logs");
  statusUrl = await page.getByRole("link", { name: /What the customer sees/ }).getAttribute("href");
  const cust = await (await browser.newContext()).newPage();
  await cust.goto(base + statusUrl);
  await see("Thanks for reaching out", cust);
  if (await cust.getByText("Checked the auth logs").count()) throw new Error("note visible to customer");
  await cust.close();
});

await step("attachments: reply and note files; customer sees only the reply's", async () => {
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  const box = page.locator("form.composer");
  await page.getByRole("tab", { name: "Reply to Hannah" }).click(); // the step before left the note tab open
  await box.getByLabel("Reply", { exact: true }).fill("Here is a screenshot of the reset page.");
  await box.getByLabel("Attach files").setInputFiles({ name: "reset-page.png", mimeType: "image/png", buffer: PNG });
  await box.getByRole("button", { name: "Send" }).click();
  await page.getByRole("link", { name: /reset-page\.png/ }).waitFor();
  await page.getByRole("tab", { name: "Internal note" }).click();
  await page.getByLabel("Internal note").fill("Server log for the team.");
  await page.locator("form.composer").getByLabel("Attach files").setInputFiles({ name: "auth.log", mimeType: "text/plain", buffer: Buffer.from("401 at 10:02 for hannah") });
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByRole("link", { name: /auth\.log/ }).waitFor();
  await page.getByRole("tab", { name: "Reply to Hannah" }).click();
  const noteHref = await page.getByRole("link", { name: /auth\.log/ }).getAttribute("href");
  const fileId = noteHref.split("/api/files/")[1].split("?")[0];
  const cust = await (await browser.newContext()).newPage();
  await cust.goto(base + statusUrl);
  await cust.getByRole("link", { name: /reset-page\.png/ }).waitFor();
  if (await cust.getByText("auth.log").count()) throw new Error("note attachment visible to the customer");
  const leak = await cust.request.get(`${base}${statusUrl.split("?")[0]}/files/${fileId}`);
  if (leak.status() !== 404) throw new Error(`customer could open a note file: ${leak.status()}`);
  const fake = await page.request.get(`${base}/api/files/00000000-0000-0000-0000-000000000000`);
  if (fake.status() !== 404) throw new Error("unknown file did not 404");
  await page.locator("form.composer").getByLabel("Attach files").setInputFiles({ name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await page.locator("form.composer").getByLabel("Reply", { exact: true }).fill("fake image");
  await page.locator("form.composer").getByRole("button", { name: "Send" }).click();
  await see("Please attach a screenshot (PNG, JPG, GIF, WebP), a PDF or a text log.");
  await cust.close();
});

await step("customer profiles: list, history and notes", async () => {
  const back = page.url();
  await page.getByRole("link", { name: "View customer profile" }).click();
  await page.waitForURL(/\/app\/customers\//);
  await see("Brightlabs");
  await page.getByRole("region", { name: "Ticket history" }).getByText("Can't log in after password reset").waitFor();
  await page.getByLabel("Notes for the team").fill("Called on Tuesday about SSO.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.getByText("Saved", { exact: true }).waitFor();
  await page.goto(`${base}/app/customers?q=kano`);
  await page.getByRole("link", { name: "David Okafor" }).waitFor();
  if (await page.getByRole("link", { name: "Hannah Lee" }).count()) throw new Error("search did not filter customers");
  await shot("customers.png");
  await page.goto(back);
});

await step("change assignee and priority", async () => {
  await page.getByLabel("Assignee").selectOption({ label: "Diego Ramos" });
  await see("assigned the ticket to Diego Ramos");
  await page.getByLabel("Priority").selectOption("high");
  await see("changed priority to high");
});

let wsId = "";

await step("knowledge base: ticket suggests an article and inserts its link", async () => {
  await page.goto(`${base}/app/portal`);
  wsId = (await page.getByLabel("Public form link").inputValue()).split("/help/")[1];
  await page.goto(`${base}/app?view=all`); // this ticket is Pending by now
  await page.getByRole("link", { name: /Can't log in after password reset/ }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  const side = page.getByRole("region", { name: "Suggested articles" });
  await side.getByText("Unlock your account after a password reset").waitFor();
  await page.getByLabel("Insert a help article link").selectOption({ label: "Unlock your account after a password reset" });
  const text = await page.getByLabel("Reply", { exact: true }).inputValue();
  if (!text.includes(`/help/${wsId}/articles/unlock-your-account-after-a-password-reset`)) throw new Error(`link not inserted: ${text}`);
  await shot("ticket-kb.png");
});

await step("knowledge base: list, drafts, write and publish an article", async () => {
  await page.getByRole("link", { name: "Knowledge base" }).first().click();
  await page.waitForURL(/\/app\/kb$/);
  await see("API rate limits by plan");
  const draftRow = page.getByRole("link", { name: /Export reports to CSV/ });
  await draftRow.getByText("Draft").waitFor();
  await shot("kb.png");
  await page.getByRole("link", { name: "New article" }).click();
  await page.waitForURL(/\/app\/kb\/new/);
  await page.getByRole("button", { name: "Save article" }).click(); // empty: browser blocks, nothing saved
  await page.getByLabel("Title").fill("Turn on two-factor sign-in");
  await page.getByLabel("Category").fill("Account & sign-in");
  await page.getByLabel("Article text").fill("Too short");
  await page.getByRole("button", { name: "Save article" }).click();
  await see("Please write at least a few sentences.");
  if ((await page.getByLabel("Title").inputValue()) !== "Turn on two-factor sign-in") throw new Error("title lost after error");
  await page.getByLabel("Article text").fill("Two-factor sign-in adds a code from your phone.\n\n1. Go to Settings → Security.\n2. Choose Turn on two-factor.\n3. Scan the QR code with your authenticator app.");
  await page.getByLabel(/^Published/).check();
  await page.getByRole("button", { name: "Save article" }).click();
  await page.waitForURL(/\/app\/kb\?saved=/);
  await page.getByRole("link", { name: /Turn on two-factor sign-in/ }).getByText("Published").waitFor();
});

await step("public help centre: search, read, vote; drafts stay hidden", async () => {
  const cust = await (await browser.newContext()).newPage();
  cust.on("pageerror", (e) => errors.push(String(e)));
  await cust.goto(`${base}/help/${wsId}/articles`);
  await see("Unlock your account after a password reset", cust);
  await see("Turn on two-factor sign-in", cust);
  if (await cust.getByText("Export reports to CSV").count()) throw new Error("draft article is public");
  await shot("help-centre.png", cust);
  await cust.getByLabel("Search help articles").fill("rate limit");
  await cust.keyboard.press("Enter");
  await cust.waitForURL(/q=rate/);
  if (await cust.getByText("Import contacts from a CSV file").count()) throw new Error("search did not filter");
  await cust.getByRole("link", { name: /API rate limits by plan/ }).click();
  await cust.waitForURL(/\/articles\/api-rate-limits-by-plan/);
  await cust.getByRole("listitem").filter({ hasText: "Starter: 60 requests per minute" }).waitFor();
  await cust.getByRole("button", { name: "Yes" }).click();
  await see("Thanks for the feedback", cust);
  await shot("help-article.png", cust);
  const r = await cust.goto(`${base}/help/${wsId}/articles/export-reports-to-csv`);
  if (r?.status() !== 404) throw new Error(`draft article answered ${r?.status()}`);
  await cust.close();
});

await step("public form suggests articles while the customer types", async () => {
  const cust = await (await browser.newContext()).newPage();
  cust.on("pageerror", (e) => errors.push(String(e)));
  await cust.goto(`${base}/help/${wsId}`);
  await cust.getByLabel("Subject").fill("Invoice has our old company address");
  const box = cust.getByRole("region", { name: "Suggested help articles" });
  await box.getByRole("link", { name: "Change the company address on your invoices" }).waitFor();
  await shot("form-suggest.png", cust);
  await cust.getByLabel("Subject").fill("zzqx");
  await box.waitFor({ state: "detached" });
  await cust.close();
});

await step("ticket insights: summary, category, priority advice, KB solution, similar tickets", async () => {
  await page.goto(`${base}/app?view=all`);
  await page.getByRole("link", { name: /Can't log in after password reset/ }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  const ins = page.getByRole("region", { name: "Ticket insights" });
  await ins.getByText("Built-in").waitFor();
  await ins.getByText("Account & sign-in").waitFor();
  await ins.getByText("Unlock your account after a password reset").waitFor();
  await ins.getByRole("link", { name: /Account locked after password reset/ }).waitFor();
  await shot("insights.png");
  await ins.getByRole("button", { name: "Apply urgent" }).click();
  await see("changed priority to urgent");
  await ins.getByRole("button", { name: /^Apply/ }).waitFor({ state: "detached" });
});

await step("escalation rule: overdue ticket is escalated and the team is notified", async () => {
  await page.getByRole("link", { name: /Notifications/ }).first().click();
  await page.waitForURL(/\/app\/notifications/);
  const row = page.getByRole("button", { name: /Unread: .*Integration with Google Calendar stopped syncing.*escalated/ });
  await row.waitFor();
  await shot("notifications.png");
  await row.click();
  await page.waitForURL(/\/app\/t\/\d+/);
  await see("Escalation rule escalated the ticket: first reply is");
  await page.getByText("Escalated", { exact: true }).first().waitFor();
  await page.goto(`${base}/app/notifications`);
  await page.getByRole("button", { name: /^#\d+ “Integration with Google Calendar/ }).waitFor(); // now read
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await page.getByRole("button", { name: "Mark all as read" }).waitFor({ state: "detached" });
  if (await page.getByRole("button", { name: /^Unread:/ }).count()) throw new Error("still unread after mark all");
});

await step("customer rates a solved ticket, a reply re-opens it, overview shows quality", async () => {
  await page.goto(`${base}/app?view=all`);
  await page.getByRole("link", { name: /Can't log in after password reset/ }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  const ticketUrl = page.url();
  await page.getByLabel("Status", { exact: true }).selectOption("solved");
  await see("changed status to solved");
  const statusHref = await page.getByRole("link", { name: "What the customer sees" }).getAttribute("href");
  const cust = await (await browser.newContext()).newPage();
  cust.on("pageerror", (e) => errors.push(String(e)));
  await cust.goto(`${base}${statusHref}`);
  await see("How did we do?", cust);
  await cust.getByLabel("4 out of 5 – Good").check({ force: true });
  await cust.getByLabel("Anything we could do better? (optional)").fill("Fast, but the lockout rule is confusing.");
  await shot("rating.png", cust);
  await cust.getByRole("button", { name: "Send rating" }).click();
  await see("You rated us 4/5", cust);
  await cust.reload();
  await see("You rated us 4/5", cust);
  if (await cust.getByRole("button", { name: "Send rating" }).count()) throw new Error("rating form still shown after rating");
  await cust.getByLabel("Add a message").fill("Actually it happened again this morning.");
  await cust.getByRole("button", { name: "Send", exact: true }).click();
  await see("Message sent", cust);
  await cust.close();
  await page.goto(ticketUrl);
  await see("rated the support 4/5");
  await see("re-opened the ticket by replying");
  await page.getByText("Rated 4/5").waitFor();
  await page.goto(`${base}/app/overview`);
  await see("Customer rating");
  await see("Reopen rate");
  const rep = page.getByRole("region", { name: "Repeated questions" });
  await rep.getByRole("link", { name: "Write an article" }).first().waitFor();
  await rep.getByText(/Covered by/).first().waitFor();
  await page.getByRole("region", { name: "Recent ratings" }).getByText("lockout rule is confusing").waitFor();
  await shot("overview-quality.png");
});

await step("customer submits the public form, agent sees it", async () => {
  await page.goto(`${base}/app/portal`);
  const link = await page.getByLabel("Public form link").inputValue();
  const cust = await (await browser.newContext()).newPage();
  await cust.goto(link);
  await cust.getByLabel("Your name").fill("Maya Ortiz");
  await cust.getByLabel("Email").fill("maya@example.com");
  await cust.getByLabel("Subject").fill("Where is my order 7781?");
  await cust.getByLabel("How can we help?").fill("I ordered last week and have no tracking number yet.");
  await cust.getByRole("button", { name: "Send request" }).click();
  await cust.waitForURL(/\/status\//);
  await see("We got your request", cust);
  await shot("customer.png", cust);
  await cust.getByLabel("Add a message").fill("Order email was maya.o@example.com, sorry!");
  await cust.getByRole("button", { name: "Send", exact: true }).click();
  await see("Message sent", cust);
  await cust.close();
  await page.goto(`${base}/app`);
  await see("Where is my order 7781?");
});

await step("public form rejects bad email", async () => {
  await page.goto(`${base}/app/portal`);
  const link = await page.getByLabel("Public form link").inputValue();
  const cust = await (await browser.newContext()).newPage();
  await cust.goto(link);
  await cust.getByLabel("Your name").fill("Bot");
  await cust.getByLabel("Email").fill("a@b"); // browsers accept this; the server must not
  await cust.getByLabel("Subject").fill("x");
  await cust.getByLabel("How can we help?").fill("hello there");
  await cust.getByRole("button", { name: "Send request" }).click();
  await see("Please enter a valid email.", cust);
  if ((await cust.getByLabel("Subject").inputValue()) !== "x") throw new Error("typed values lost after error");
  await cust.close();
});

await step("create a ticket by hand", async () => {
  await page.goto(`${base}/app/new`);
  await page.getByLabel("Customer name").fill("Leo Grant");
  await page.getByLabel("Customer email").fill("leo@grant.dev");
  await page.getByLabel("Subject").fill("Phone call: cannot add team members");
  await page.getByLabel("What did the customer say?").fill("Leo called, the invite button is greyed out.");
  await page.getByLabel("Priority").selectOption("high");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await page.waitForURL(/\/app\/t\/\d+/);
  await see("Phone call: cannot add team members");
});

await step("overview, saved replies, team", async () => {
  await page.goto(`${base}/app/overview`);
  await see("New and solved, last 14 days");
  await shot("overview.png");
  await page.goto(`${base}/app/replies`);
  await page.getByLabel("Title").fill("Password reset steps");
  await page.getByLabel("Text").fill("Hi {{name}},\n\nUse the Forgot password link on the sign-in page.");
  await page.getByRole("button", { name: "Save reply" }).click();
  await page.getByRole("heading", { name: "Password reset steps" }).waitFor();
  await page.goto(`${base}/app/team`);
  await see("Priya Shah");
});

await step("signed-out visitor cannot open the inbox", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await see("Invoice shows the wrong company address");
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
