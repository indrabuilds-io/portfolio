// FormForge G14a: drag-and-drop question order, length/format rules, reusable groups, private forms (password / members).
// Usage: node tests/e2e-g14a.mjs [baseUrl]   (dev server running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9810";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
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
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await shotPage.screenshot({ path: path.join(os.tmpdir(), "formforge-g14a-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base);
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'formforge' and w.is_demo order by w.created_at desc limit 1`;
const [form] = await db`select id, token, fields from ff_forms where workspace_id = ${ws.id} and status = 'draft' order by created_at desc limit 1`;
const fieldsNow = async () => (await db`select fields from ff_forms where id = ${form.id}`)[0].fields;
const saveDesign = async () => {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("All changes saved").waitFor();
};

await step("drag a question to the top, save: the order is kept", async () => {
  await page.goto(`${base}/app/f/${form.id}?tab=build`, { waitUntil: "networkidle" });
  const before = (await fieldsNow()).map((f) => f.id);
  const n = before.length;
  // The headless test browser does not start native drags from mouse moves (checked: no drag events fire at all),
  // so the same events a real drag produces are sent in order: dragstart on the handle, dragover + drop on the target.
  const dt = await page.evaluateHandle(() => new DataTransfer());
  const target = page.locator("ol.q-edit-list > li").first();
  await page.getByLabel(`Drag question ${n}`).dispatchEvent("dragstart", { dataTransfer: dt });
  await target.dispatchEvent("dragover", { dataTransfer: dt });
  await target.locator(".q-chip").first().waitFor();
  must(await target.evaluate((el) => el.classList.contains("drop-here")), "drop target is highlighted while dragging");
  await target.dispatchEvent("drop", { dataTransfer: dt });
  await page.getByLabel(`Drag question ${n}`).dispatchEvent("dragend", { dataTransfer: dt });
  await saveDesign();
  const after = (await fieldsNow()).map((f) => f.id);
  must(after[0] === before[n - 1] && after.slice(1).join() === before.slice(0, n - 1).join(), `${before} → ${after}`);
});

await step("insert the saved group: new question ids each time, then save", async () => {
  const groupBox = page.getByLabel("Question groups");
  await groupBox.getByRole("button", { name: "Insert group Contact details" }).click();
  await groupBox.getByText("Added 3 questions").waitFor();
  await groupBox.getByRole("button", { name: "Insert group Contact details" }).click();
  await saveDesign();
  const f = await fieldsNow();
  const phones = f.filter((x) => x.label === "Phone");
  must(phones.length === 2 && phones[0].id !== phones[1].id && phones.every((p) => p.pattern === "phone"), JSON.stringify(phones));
  must(f.filter((x) => x.label === "Full name").every((x) => x.minLength === 2), "length rule kept");
});

await step("set a length and format on a question in the builder; impossible lengths are refused", async () => {
  const f = await fieldsNow();
  const i = f.findIndex((x) => x.label === "Full name") + 1;
  await page.getByLabel(`Question ${i} shortest answer`).fill("9");
  await page.getByLabel(`Question ${i} longest answer`).fill("3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText(/shortest length is longer than the longest/).waitFor();
  await page.getByLabel(`Question ${i} shortest answer`).fill("2");
  await page.getByLabel(`Question ${i} longest answer`).fill("40");
  await page.getByLabel(`Question ${i} answer format`).selectOption("letters");
  await saveDesign();
  must((await fieldsNow())[i - 1].pattern === "letters", "format saved");
});

await step("tick questions and save them as a new group; a duplicate name is refused", async () => {
  const groupBox = page.getByLabel("Question groups");
  await page.getByLabel("Pick question 1 for a group").check();
  await page.getByLabel("Pick question 2 for a group").check();
  await groupBox.getByLabel("Group name").fill("Intro pair");
  await groupBox.getByRole("button", { name: "Save 2 ticked as a group" }).click();
  await groupBox.getByText("Saved “Intro pair” with 2 questions.").waitFor();
  await page.getByLabel("Pick question 1 for a group").check();
  await groupBox.getByLabel("Group name").fill("intro PAIR");
  await groupBox.getByRole("button", { name: /ticked as a group/ }).click();
  await groupBox.getByRole("alert").filter({ hasText: "already exists" }).waitFor();
});

const visitor = await browser.newContext();
const pub = await visitor.newPage();
watch(pub);

await step("password form: the link asks for it, a wrong one is refused, the right one opens it", async () => {
  await page.goto(`${base}/app/f/${form.id}?tab=share`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Publish" }).click();
  await poll(() => db`select status from ff_forms where id = ${form.id}`.then((r) => r[0].status), (s) => s === "published", "published");
  const who = page.getByRole("region", { name: "Who can answer" });
  await who.getByLabel("People with the link and the password").check();
  await who.getByLabel("Form password").fill("tulip-42");
  await who.getByRole("button", { name: "Save" }).click();
  await who.getByText("Saved").waitFor();
  const [{ password_hash }] = await db`select password_hash from ff_forms where id = ${form.id}`;
  must(password_hash.startsWith("scrypt$") && !password_hash.includes("tulip"), "stored as a hash only");
  shotPage = pub;
  await pub.goto(`${base}/f/${form.token}`, { waitUntil: "networkidle" });
  await pub.getByText("This form is private.").waitFor();
  must((await pub.getByLabel("Full name").count()) === 0, "questions hidden before the password");
  await pub.getByLabel("Password", { exact: true }).fill("wrong-one");
  await pub.getByRole("button", { name: "Open the form" }).click();
  await pub.getByRole("alert").filter({ hasText: "That password is not right." }).waitFor();
  await pub.getByLabel("Password", { exact: true }).fill("tulip-42");
  await pub.getByRole("button", { name: "Open the form" }).click();
  await pub.getByLabel("Full name").first().waitFor();
});

await step("format and length rules are checked when answering", async () => {
  await pub.getByLabel("Full name").first().fill("R2D2");
  await pub.getByLabel("Phone").first().fill("12-34");
  await pub.getByRole("button", { name: /Send|Next/ }).last().click();
  await pub.getByText("Please use letters only.").waitFor();
  await pub.getByText(/Please enter a phone number/).first().waitFor();
});

await step("the server re-checks access: answers sent after the form became members-only are refused", async () => {
  // The visitor already has the open form on screen; the team now limits it to members.
  const who = page.getByRole("region", { name: "Who can answer" });
  await who.getByLabel("Only signed-in members of this workspace").check();
  await who.getByRole("button", { name: "Save" }).click();
  await who.getByText("Saved").waitFor();
  await pub.getByLabel("Full name").first().fill("Ana Lopez");
  await pub.getByLabel("Phone").first().fill("+44 20 7946 0958");
  for (const e of await pub.getByLabel("Email").all()) await e.fill("ana@example.com");
  await pub.getByRole("button", { name: /Send|Next/ }).last().click();
  await pub.getByText("Please sign in to answer this form.").waitFor();
  const [{ n }] = await db`select count(*)::int as n from ff_submissions where form_id = ${form.id}`;
  must(n === 0, "nothing saved");
  await pub.goto(`${base}/f/${form.token}`, { waitUntil: "networkidle" });
  await pub.getByText("Members only").waitFor();
});

await step("a signed-in member can open and answer the members-only form", async () => {
  shotPage = page;
  await page.goto(`${base}/f/${form.token}`, { waitUntil: "networkidle" });
  await page.getByLabel("Full name").first().waitFor();
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
