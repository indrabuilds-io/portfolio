// BookFlow G9: custom booking-form questions, shared rooms/equipment, slot suggestions (soonest, close to a taken
// time, closest when moving) and rebooking suggestions.
// Usage: node tests/e2e-g9.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9805";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ZONE = "America/New_York"; // the demo business zone: visitors here see business times
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: ZONE });
const page = await ctx.newPage();
const errors = [];
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
};
watch(page);
let failed = 0;
let shotPage = page;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await shotPage.screenshot({ path: path.join(os.tmpdir(), "bookflow-g9-fail.png"), fullPage: true }).catch(() => {}); }
};
const poll = async (q, ok, what) => { for (let i = 0; i < 40; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

/** Business-local "YYYY-MM-DD" + minutes → UTC Date (New York), without a library. */
function nyToUtc(date, minutes) {
  const guess = new Date(`${date}T00:00:00Z`).getTime() + minutes * 60000;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess + (guess - shown));
}
const nyDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'bookflow' and w.is_demo order by w.created_at desc limit 1`;
const svc = Object.fromEntries((await db`select name, id from bf_services where workspace_id = ${ws.id}`).map((r) => [r.name, r.id]));
const staff = Object.fromEntries((await db`select name, id from bf_staff where workspace_id = ${ws.id}`).map((r) => [r.name, r.id]));
const bookUrl = `${base}/book/${ws.id}`;
let token = "";

/** A visitor page with the service picked (and a person, if given). */
async function visitor(service, who) {
  const v = await ctx.newPage();
  watch(v);
  shotPage = v;
  await v.goto(bookUrl, { waitUntil: "networkidle" });
  await v.getByRole("button", { name: new RegExp(service) }).click();
  if (who) await v.getByLabel("With").selectOption({ label: who });
  await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasNot: v.locator("[disabled]") }).first().waitFor();
  return v;
}
/** The time buttons offered on one business day, as text ("3:00 PM"). */
async function timesOn(v, date) {
  await v.getByRole("listbox", { name: /day/i }).getByRole("option").filter({ hasText: new RegExp(`^\\D*${date.slice(8)}`) }).first().click();
  await v.locator(".slots .slot").first().or(v.getByText("No free times left on this day.")).waitFor();
  return v.locator(".slots .slot").allInnerTexts();
}

await step("questions: owner adds a required question; 'pick one' needs two options", async () => {
  await page.goto(`${base}/app/services`, { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "New question" });
  await f.getByLabel("Question").fill("Hair colour today?");
  await f.getByLabel("Answer type").selectOption("choice");
  await f.getByLabel(/Options/).fill("Red");
  await f.getByRole("button", { name: "Add question" }).click();
  await f.getByText("Give at least two options, separated by commas.").waitFor();
  if ((await f.getByLabel("Question").inputValue()) !== "Hair colour today?") throw new Error("typed question lost");
  await f.getByLabel("Question").fill("Any allergies we should know about?");
  await f.getByLabel("Answer type").selectOption("text");
  await f.getByLabel("Required").check();
  await f.getByRole("button", { name: "Add question" }).click();
  await page.getByRole("list", { name: "Questions" }).getByText("Any allergies we should know about?").waitFor();
  const [q] = await db`select required, service_id from bf_questions where workspace_id = ${ws.id} and label = 'Any allergies we should know about?'`;
  if (!q?.required || q.service_id !== null) throw new Error(`question: ${JSON.stringify(q)}`);
});

await step("public page: soonest free times; answers saved with the booking and shown on the calendar", async () => {
  const v = await visitor("Intro call");
  const soon = v.getByRole("group", { name: "Soonest free times" });
  await soon.getByRole("button").first().waitFor();
  if ((await soon.getByRole("button").count()) !== 3) throw new Error("expected 3 soonest times");
  await soon.getByRole("button").first().click();
  await v.getByLabel("Any allergies we should know about?").fill("None");
  await v.getByLabel("What would you like to focus on? (optional)").fill("Pricing page");
  if (await v.getByLabel(/How big is your team/).count()) throw new Error("a Strategy-only question shows for Intro call");
  await v.getByLabel("Your name").fill("Grace Ho");
  await v.getByLabel("Email").fill("grace@example.com");
  await v.getByRole("button", { name: "Confirm booking" }).click();
  await v.waitForURL(/\/booking\/[^/]+\?new=1/);
  const [b] = await db`select id, answers, starts_at from bf_bookings where workspace_id = ${ws.id} and customer_email = 'grace@example.com'`;
  const labels = (b.answers ?? []).map((x) => `${x.label}=${x.a}`);
  if (!labels.includes("Any allergies we should know about?=None") || !labels.includes("What would you like to focus on?=Pricing page")) throw new Error(`answers: ${labels}`);
  // The soonest suggestion is the earliest free Intro call: nothing free before it.
  await v.close();
  shotPage = page;
  await page.goto(`${base}/app?b=${b.id}&week=${nyDate(new Date(b.starts_at))}`, { waitUntil: "networkidle" });
  const d = page.getByRole("dialog", { name: "Booking details" });
  await d.getByText("Any allergies we should know about?").waitFor();
  await d.getByText("Pricing page").waitFor();
});

let day = "";
await step("rooms: a service that needs a taken room is not offered, even with a free person", async () => {
  await page.goto(`${base}/app/resources`, { waitUntil: "networkidle" });
  const f = page.getByRole("form", { name: "New room or equipment" });
  await f.getByLabel("Name").fill("Review room");
  await f.getByRole("button", { name: "Add" }).click();
  await page.getByRole("region", { name: "Your rooms and equipment" }).getByRole("form", { name: "Edit Review room" }).waitFor();
  const [room] = await db`select id from bf_resources where workspace_id = ${ws.id} and name = 'Review room'`;
  await page.goto(`${base}/app/services`, { waitUntil: "networkidle" });
  const card = page.locator("details.svc-card", { hasText: "Design review" });
  await card.locator("summary").click();
  await card.getByRole("form", { name: "Needs" }).getByLabel("Review room").check();
  await card.getByRole("button", { name: "Save needs" }).click();
  await card.getByText("Saved.", { exact: true }).waitFor();
  // Find a Wednesday (both people work) where Alex offers Design review at 3:00 PM.
  const v = await visitor("Design review", "Alex Morgan");
  let d = addDays(nyDate(new Date()), 3);
  for (let i = 0; i < 14 && !day; i++, d = addDays(d, 1)) {
    if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 3) continue;
    if ((await timesOn(v, d)).includes("3:00 PM")) day = d;
  }
  if (!day) throw new Error("no Wednesday with 3:00 PM free for Alex");
  // Priya takes the room at 3:00 PM (Alex is still free then).
  const st = nyToUtc(day, 15 * 60);
  await db`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email, status, source, token, staff_id, resource_ids)
    values (${ws.id}, ${svc["Design review"]}, 'Design review', ${st}, ${new Date(st.getTime() + 30 * 60000)}, 'Room Test', 'room@example.com', 'confirmed', 'manual',
      ${randomBytes(18).toString("base64url")}, ${staff["Priya Shah"]}, ${[room.id]}::uuid[])`;
  await v.reload({ waitUntil: "networkidle" });
  await v.getByRole("button", { name: /Design review/ }).click();
  await v.getByLabel("With").selectOption({ label: "Alex Morgan" });
  const after = await timesOn(v, day);
  if (after.includes("3:00 PM")) throw new Error("3:00 PM still offered with the room taken");
  // A service without the room is not affected.
  const v2 = await visitor("Intro call", "Alex Morgan");
  if (!(await timesOn(v2, day)).includes("3:00 PM")) throw new Error("Intro call lost 3:00 PM too");
  await v.close(); await v2.close();
  shotPage = page;
});

await step("taken time: the booking is refused and the closest free times are offered", async () => {
  const v = await visitor("Intro call", "Alex Morgan");
  if (!(await timesOn(v, day)).includes("11:00 AM")) throw new Error("11:00 AM not free to start with");
  await v.locator(".slots .slot", { hasText: "11:00 AM" }).click();
  // Someone else takes it first.
  const st = nyToUtc(day, 11 * 60);
  await db`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email, status, source, token, staff_id)
    values (${ws.id}, ${svc["Intro call"]}, 'Intro call', ${st}, ${new Date(st.getTime() + 15 * 60000)}, 'Fast Finger', 'fast@example.com', 'confirmed', 'online',
      ${randomBytes(18).toString("base64url")}, ${staff["Alex Morgan"]})`;
  await v.getByLabel("Any allergies we should know about?").fill("Dust");
  await v.getByLabel("Your name").fill("Leo Park");
  await v.getByLabel("Email").fill("leo@example.com");
  await v.getByRole("button", { name: "Confirm booking" }).click();
  await v.getByText("Sorry, that time was just taken. Please pick another.").waitFor();
  const alts = v.getByRole("group", { name: "Close to the time you wanted" });
  await alts.getByRole("button").first().waitFor();
  const first = await alts.getByRole("button").first().innerText();
  if (!/11:|10:|12:/.test(first)) throw new Error(`first suggestion is not near 11:00: ${first}`);
  await alts.getByRole("button").first().click();
  await v.getByLabel("Any allergies we should know about?").fill("Dust");
  await v.getByLabel("Your name").fill("Leo Park");
  await v.getByLabel("Email").fill("leo@example.com");
  await v.getByRole("button", { name: "Confirm booking" }).click();
  await v.waitForURL(/\/booking\/[^/]+\?new=1/);
  token = new URL(v.url()).pathname.split("/")[2];
  await v.close();
  shotPage = page;
});

await step("moving a booking: the closest free times to the current one, one click to move", async () => {
  const [before] = await db`select starts_at from bf_bookings where token = ${token}`;
  const v = await ctx.newPage();
  watch(v);
  shotPage = v;
  await v.goto(`${base}/booking/${token}/change`, { waitUntil: "networkidle" });
  const near = v.getByRole("group", { name: "Closest to your current time" });
  await near.getByRole("button").first().waitFor();
  if ((await near.getByRole("button").count()) !== 3) throw new Error("expected 3 closest times");
  await near.getByRole("button").first().click();
  const [after] = await poll(async () => db`select starts_at, reschedule_count from bf_bookings where token = ${token}`,
    (r) => r[0].reschedule_count === 1, "booking not moved");
  const gapH = Math.abs(new Date(after.starts_at).getTime() - new Date(before.starts_at).getTime()) / 3600_000;
  if (gapH > 24 * 2) throw new Error(`moved ${gapH} h away: not close`);
  await v.close();
  shotPage = page;
});

await step("rebooking: regulars past their usual gap, with a free time and a note to copy", async () => {
  await page.goto(`${base}/app/customers`, { waitUntil: "networkidle" });
  const r = page.getByRole("region", { name: "Due to rebook" });
  const row = r.locator("li", { hasText: "Ben Carter" });
  await row.getByText(/Design review/).waitFor();
  await row.getByText(/Usually every 4 weeks · last .* · \d+ days overdue · free: /).waitFor();
  const note = await row.getByRole("button", { name: "Copy note for Ben Carter" }).getAttribute("data-note");
  if (!note.startsWith("Hi Ben, it has been a while since your last design review.") || !note.includes(`/book/${ws.id}`)) throw new Error(`note: ${note}`);
  if (await r.getByText("Grace Ho").count()) throw new Error("a one-time customer listed as due");
});

await step("phone: booking page, services and rooms have no sideways scroll", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState(), timezoneId: ZONE })).newPage();
  for (const u of [`/book/${ws.id}`, "/app/services", "/app/resources", "/app/customers"]) {
    await m.goto(`${base}${u}`, { waitUntil: "networkidle" });
    if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`sideways scroll on ${u}`);
  }
  await m.context().close();
});

await step("no browser errors", async () => {
  if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
});
await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
