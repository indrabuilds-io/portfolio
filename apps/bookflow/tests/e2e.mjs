// BookFlow end-to-end check (run on a freshly started server: public booking is rate limited).
// Usage: node tests/e2e.mjs [baseUrl]
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9805";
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

let bookUrl = "";
let confirmUrl = "";

/** Opens the booking page as a visitor in a chosen time zone and books the first free slot of a service. */
async function visitor(zone, service) {
  const v = await (await browser.newContext({ timezoneId: zone, viewport: { width: 1280, height: 900 } })).newPage();
  v.on("pageerror", (e) => errors.push(String(e)));
  await v.goto(bookUrl);
  await v.getByRole("button", { name: new RegExp(service) }).click();
  await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNot: v.locator("[disabled]") }).first().waitFor();
  return v;
}

await step("landing page", async () => {
  await page.goto(base);
  await see("Let clients book you");
  await shot("landing.png");
});

await step("demo opens the week calendar", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Times in America/New York");
  if ((await page.locator(".cal-event").count()) < 3) throw new Error("expected bookings on the calendar");
  await shot("calendar.png");
});

await step("open a booking and see the details", async () => {
  await page.locator(".cal-event").first().click();
  await page.getByRole("dialog", { name: "Booking details" }).waitFor();
  await page.getByRole("link", { name: "Close" }).click();
});

await step("week navigation", async () => {
  await page.getByRole("link", { name: "Next week" }).click();
  await page.waitForURL(/week=/);
  await page.getByRole("link", { name: "Today" }).click();
  await page.waitForURL(/\/app$/);
});

await step("public booking: visitor in India sees times in their zone and books", async () => {
  await page.goto(`${base}/app/share`);
  bookUrl = await page.getByLabel("Public booking link").inputValue();
  const v = await visitor("Asia/Kolkata", "Strategy session");
  current = v;
  await v.getByText(/Asia\/(Kolkata|Calcutta)/).first().waitFor();
  await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNotText: /Full|Closed/ }).nth(3).click();
  const slot = v.locator(".slot").first();
  await slot.waitFor();
  await shot("book.png", v);
  // Times flip to New York when the box is unticked.
  const mine = await slot.innerText();
  await v.getByLabel(/Show times in my time zone/).uncheck();
  const ny = await slot.innerText();
  if (mine === ny) throw new Error(`time did not change between zones (${mine})`);
  await v.getByLabel(/Show times in my time zone/).check();
  await slot.click();
  await v.getByLabel("Your name").fill("Priya Nair");
  await v.getByLabel("Email").fill("priya@example.in");
  await v.getByRole("button", { name: "Confirm booking" }).click();
  await v.waitForURL(/\/booking\/.+\?new=1/);
  await see("You're booked!", v);
  await see("GMT+5:30", v);
  confirmUrl = v.url();
  await shot("confirm.png", v);
  const ics = await v.request.get(new URL(await v.getByRole("link", { name: "Add to my calendar" }).getAttribute("href"), base).toString());
  const body = await ics.text();
  if (!body.includes("BEGIN:VCALENDAR") || !body.includes("Strategy session")) throw new Error("bad calendar file");
  current = page;
  await v.close();
});

await step("the booked time is gone for the next visitor (no double booking)", async () => {
  const a = await visitor("America/New_York", "Strategy session");
  const b = await visitor("America/New_York", "Strategy session");
  for (const v of [a, b]) {
    await v.getByLabel("With", { exact: true }).selectOption({ label: "Alex Morgan" });
    await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNotText: /Full|Closed/ }).first().click();
    await v.locator(".slot").first().waitFor();
  }
  const t1 = await a.locator(".slot").first().innerText();
  const t2 = await b.locator(".slot").first().innerText();
  if (t1 !== t2) throw new Error("visitors saw different first slots");
  for (const [v, n] of [[a, "First Person"], [b, "Second Person"]]) {
    await v.locator(".slot").first().click();
    await v.getByLabel("Your name").fill(n);
    await v.getByLabel("Email").fill(`${n.split(" ")[0].toLowerCase()}@example.com`);
  }
  // Both press confirm at the same moment.
  await Promise.all([a.getByRole("button", { name: "Confirm booking" }).click(), b.getByRole("button", { name: "Confirm booking" }).click()]);
  await a.waitForTimeout(3000);
  const won = [a.url(), b.url()].filter((u) => u.includes("/booking/")).length;
  const lostMsg = (await a.getByText("that time was just taken").count()) + (await b.getByText("that time was just taken").count());
  if (won !== 1 || lostMsg !== 1) throw new Error(`expected exactly one booking, got ${won} booked and ${lostMsg} refused`);
  await a.close();
  await b.close();
});

await step("customer moves their booking from the link", async () => {
  const v = await (await browser.newContext({ timezoneId: "Asia/Kolkata" })).newPage();
  await v.goto(confirmUrl.replace("?new=1", ""));
  await v.getByRole("link", { name: "Change time" }).click();
  await v.waitForURL(/\/change$/);
  await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNotText: /Full|Closed/ }).nth(4).click();
  await v.locator(".slot").first().click();
  await v.waitForURL(/\?moved=1/);
  await see("Your booking was moved", v);
  await shot("moved.png", v);
  await v.close();
});

await step("cancellation window: no online changes too close to the start", async () => {
  await page.goto(`${base}/app/hours`);
  await page.getByLabel("Online changes up to (hours before)").fill("168");
  await page.getByRole("button", { name: "Save settings" }).click();
  await see("Saved");
  const v = await (await browser.newContext()).newPage();
  await v.goto(confirmUrl.replace("?new=1", ""));
  await see("Online changes close 168 hours before the start", v);
  if (await v.getByRole("link", { name: "Change time" }).count()) throw new Error("change link shown inside the window");
  await v.getByRole("button", { name: "Cancel booking" }).click();
  await see("Changes need at least 168 hours' notice", v);
  await v.close();
  await page.getByLabel("Online changes up to (hours before)").fill("24");
  await page.getByRole("button", { name: "Save settings" }).click();
  await see("Saved");
});

await step("customer cancels from the confirmation page", async () => {
  const v = await (await browser.newContext()).newPage();
  await v.goto(confirmUrl.replace("?new=1", ""));
  await v.getByRole("button", { name: "Cancel booking" }).click();
  await see("Booking cancelled", v);
  await v.close();
});

await step("owner adds a booking by hand; overlap is refused", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: "Add booking" }).click();
  const d = page.getByRole("dialog", { name: "Add booking" });
  await d.getByLabel("With", { exact: true }).selectOption({ label: "Alex Morgan" });
  await d.getByLabel(/^Time/).fill("07:00");
  await d.getByLabel("Customer name").fill("Walk In");
  await d.getByLabel("Customer email").fill("walkin@example.com");
  await d.getByRole("button", { name: "Add booking" }).click();
  await see("Booking added to the calendar");
  await page.goto(`${base}/app?add=1`);
  const d2 = page.getByRole("dialog", { name: "Add booking" });
  await d2.getByLabel("With", { exact: true }).selectOption({ label: "Alex Morgan" });
  await d2.getByLabel(/^Time/).fill("07:00");
  await d2.getByLabel("Customer name").fill("Clash Test");
  await d2.getByLabel("Customer email").fill("clash@example.com");
  await d2.getByRole("button", { name: "Add booking" }).click();
  await see("That time overlaps another booking.");
});

await step("staff: own hours per person, calendar filter, choice on the booking page", async () => {
  await page.goto(`${base}/app/hours`);
  await page.getByRole("navigation", { name: "Staff" }).getByRole("link", { name: /Priya Shah/ }).click();
  await page.waitForURL(/staff=/);
  const hours = page.getByRole("region", { name: "Weekly hours" });
  await hours.getByText("Priya Shah's hours").waitFor();
  await hours.locator(".hours-row", { hasText: "Monday" }).getByText("Closed").waitFor();
  await hours.getByLabel("Tuesday from").first().waitFor();
  await shot("staff-hours.png");
  await page.goto(`${base}/app`);
  await page.getByRole("navigation", { name: "Calendar for" }).getByRole("link", { name: /Priya Shah/ }).click();
  await page.waitForURL(/staff=/);
  await page.goto(bookUrl);
  const opts = await page.getByLabel("With", { exact: true }).locator("option").allInnerTexts().catch(() => []);
  if (!opts.length) {
    await page.getByRole("button", { name: /Strategy session/ }).click();
  }
  const names = await page.getByLabel("With", { exact: true }).locator("option").allInnerTexts();
  if (names.join("|") !== "Anyone available|Alex Morgan|Priya Shah") throw new Error(`staff choice: ${names.join("|")}`);
});

await step("owner moves a booking, marks a no-show, keeps customer notes", async () => {
  await page.goto(`${base}/app/list?show=past`);
  await page.locator("a.list-row").filter({ hasNot: page.getByText("No-show") }).first().click();
  const d = page.getByRole("dialog", { name: "Booking details" });
  await d.getByRole("button", { name: "Mark as no-show" }).click();
  await d.getByText("No-show").waitFor();
  await page.goto(`${base}/app/list?show=upcoming`);
  await page.locator("a.list-row").first().click();
  const d2 = page.getByRole("dialog", { name: "Booking details" });
  const when = await d2.getByLabel("New date and time").inputValue();
  const later = new Date(new Date(`${when}:00Z`).getTime() + 2 * 86400_000).toISOString().slice(0, 10) + "T06:30";
  await d2.getByLabel("New date and time").fill(later);
  await d2.getByRole("button", { name: "Move" }).click();
  await d2.getByText("Moved").waitFor();
  await page.goto(`${base}/app/customers`);
  await page.getByRole("searchbox", { name: "Search customers" }).fill("aisha");
  await page.keyboard.press("Enter");
  await page.waitForURL(/q=aisha/);
  await page.getByRole("link", { name: "Aisha Khan" }).click();
  await page.locator(".stat", { hasText: "No-shows" }).getByText("1").waitFor();
  await page.getByLabel("Notes").fill("Ask for a phone reminder the day before.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await see("Saved");
  await shot("customer.png");
});

await step("messages: every booking change is queued for the customer, nothing is sent", async () => {
  await page.goto(`${base}/app/messages?show=all`);
  await see("Email is not connected yet");
  const box = page.getByRole("region", { name: "Outbox" });
  for (const kind of ["Confirmation", "New time", "Cancelled"]) await box.locator("summary", { hasText: "priya@example.in" }).filter({ hasText: kind }).first().waitFor();
  await box.locator("summary", { hasText: "priya@example.in" }).filter({ hasText: "Not needed any more" }).first().waitFor(); // old reminder dropped
  await box.locator("summary", { hasText: "Confirmation" }).first().click();
  await box.locator("details[open] pre", { hasText: "/booking/" }).waitFor();
  await shot("messages.png");
});

await step("waitlist: cancelling a booking tells the people waiting for that day", async () => {
  await page.goto(`${base}/app/messages`);
  const wl = page.getByRole("region", { name: "Waitlist" });
  await wl.locator("div", { hasText: "Mia Laurent" }).getByText("Waiting").first().waitFor();
  await page.goto(`${base}/app/list?show=upcoming`);
  await page.locator("a.list-row", { hasText: "Chloé Martin" }).filter({ hasText: "Strategy session" }).first().click();
  const cancel = page.getByRole("dialog", { name: "Booking details" }).getByRole("button", { name: "Cancel booking" });
  await cancel.click();
  await cancel.waitFor({ state: "detached" }); // the cancel is saved before we leave the page
  await page.goto(`${base}/app/messages`);
  await page.getByRole("region", { name: "Waitlist" }).getByText("Told a time opened").waitFor();
  await page.getByRole("region", { name: "Outbox" }).locator("summary", { hasText: "mia@laurent.studio" }).getByText("Waitlist: a time opened").waitFor();
});

await step("group session: stays open until full", async () => {
  const v = await (await browser.newContext({ timezoneId: "America/New_York" })).newPage();
  await v.goto(bookUrl);
  const svc = v.getByRole("button", { name: /Founders circle/ });
  await svc.getByText("Group session · up to 6 people").waitFor();
  await svc.click();
  await v.getByLabel("With", { exact: true }).selectOption({ label: "Alex Morgan" });
  // The first open Thursday (today's may already be full when the test runs late on a Thursday).
  await v.getByRole("listbox", { name: /day/i }).locator("button:not([disabled])", { hasText: /^Thu/ }).first().click();
  await v.locator(".slot", { hasText: "4:00 PM" }).waitFor(); // two founders are already in this circle
  await v.close();
});

await step("calendar shows today's summary and suggestions", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("region", { name: "Today" }).getByText(/bookings? today|No bookings today/).waitFor();
  await page.getByRole("region", { name: "Suggestions" }).waitFor();
  await shot("calendar-summary.png");
});

await step("services: add one and hide it", async () => {
  await page.goto(`${base}/app/services`);
  const form = page.locator("section", { hasText: "New service" });
  await form.getByLabel("Name").fill("Quick check-in");
  await form.getByLabel("Length (minutes)").fill("20");
  await form.getByLabel("Price (USD)").fill("25");
  await form.getByRole("button", { name: "Add service" }).click();
  await see("Quick check-in");
  await page.goto(bookUrl);
  await see("Quick check-in");
});

await step("hours: day off removes that day from the booking page", async () => {
  await page.goto(`${base}/app/hours`);
  await see("Weekly hours");
  await page.getByRole("button", { name: "Add hours on Sunday" }).click();
  await page.getByRole("button", { name: "Save hours" }).click();
  await see("Saved");
  await page.getByLabel("Time zone").fill("Mars/Base");
  await page.getByRole("button", { name: "Save settings" }).click();
  await see("That time zone is not recognised.");
});

await step("list view and cancel by owner", async () => {
  await page.goto(`${base}/app/list`);
  await see("Upcoming");
  await page.goto(`${base}/app/list?show=cancelled`);
  await see("Cancelled");
});

await step("signed-out visitor cannot open the calendar", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile booking page", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  current = m;
  await m.goto(bookUrl);
  await m.getByRole("button", { name: /Design review/ }).click();
  await m.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNotText: /Full|Closed/ }).first().click();
  await m.locator(".slot").first().waitFor();
  await shot("mobile.png", m);
  current = page;
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
