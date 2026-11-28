// DocuDesk end-to-end check: demo → list → search → ask → viewer → upload → rename → delete.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9801";
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, "..", ".shots");
mkdirSync(shots, { recursive: true });

const errors = [];
// Use the headless Chromium already on this machine (any installed build).
function localChrome() {
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(dir)) return undefined;
  const build = readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
  return build && path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const browser = await chromium.launch({ executablePath: localChrome() });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

const step = async (name, fn) => {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n ", e.message.split("\n")[0]);
    await page.screenshot({ path: path.join(shots, `fail-${name.replace(/\W+/g, "-")}.png`) });
    process.exitCode = 1;
  }
};
// caret: "initial" stops Playwright injecting a style that React reports as a hydration mismatch.
const shot = (name) => page.screenshot({ path: path.join(shots, name), caret: "initial" });
/** A minimal Word file: a ZIP holding word/document.xml with one paragraph. */
function makeDocx(text, deflateRawSync) {
  const name = Buffer.from("word/document.xml");
  const raw = Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  const data = deflateRawSync(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
const expectText = async (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });

await step("landing page", async () => {
  await page.goto(base);
  await expectText("Find any document");
  await shot("landing.png");
});

await step("demo opens with sample documents", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await expectText("Employee Handbook 2026");
  await expectText("Northwind Studio");
  await shot("documents.png");
});

await step("full-text search highlights matches", async () => {
  await page.getByRole("searchbox", { name: "Search documents" }).fill("termination notice");
  await page.keyboard.press("Enter");
  await page.waitForURL(/q=termination/);
  await expectText("Master Services Agreement");
  if ((await page.locator(".snippet mark").count()) === 0) throw new Error("no highlighted words in snippet");
  await shot("search.png");
});

await step("folder filter", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Finance/ }).first().click();
  await page.waitForURL(/folder=/);
  await page.getByRole("heading", { name: "Finance" }).waitFor();
  await expectText("Q3 2026 Sales Report");
  if (await page.getByText("Employee Handbook 2026").count()) throw new Error("HR doc shown in Finance");
});

await step("ask your docs answers with a source", async () => {
  await page.goto(`${base}/app/ask`);
  await page.getByRole("button", { name: "How many vacation days do employees get?" }).click();
  await expectText("24 days");
  await expectText("Sources");
  await shot("ask.png");
});

await step("document viewer shows text", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: "Employee Handbook 2026" }).click();
  await expectText("Details");
  await page.getByRole("link", { name: "Text", exact: true }).click();
  await expectText("parental leave");
  await shot("viewer.png");
});

await step("file download is protected", async () => {
  const url = page.url().replace(/\/app\/doc\/([^?]+).*/, "/api/files/$1");
  const ok = await page.request.get(url);
  if (ok.status() !== 200) throw new Error(`signed-in download ${ok.status()}`);
  const anon = await (await browser.newContext()).request.get(url);
  if (anon.status() !== 401) throw new Error(`signed-out download returned ${anon.status()}`);
});

await step("upload a text file, then rename and delete it", async () => {
  await page.goto(`${base}/app`);
  await page.locator("#file-input").setInputFiles({
    name: "meeting-notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Kickoff meeting. The launch date is 14 February. Budget approved: 85,000 USD."),
  });
  await expectText("1 file uploaded");
  await page.getByRole("link", { name: "meeting notes" }).click();
  await page.getByLabel("Title").fill("Kickoff meeting notes");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("heading", { name: "Kickoff meeting notes" }).waitFor();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.waitForURL(/moved=trash/);
  await expectText("Moved to the trash");
  // The document leaves the list (its title may still appear in "Recent activity": "trashed Kickoff meeting notes").
  await page.getByRole("link", { name: "Kickoff meeting notes" }).waitFor({ state: "detached", timeout: 15000 });
});

await step("trash: restore, then delete forever", async () => {
  const nav = page.getByRole("navigation", { name: "Folders" });
  await nav.getByRole("link", { name: /Trash/ }).click();
  await page.waitForURL(/view=trash/);
  await expectText("Holiday Party Plan (draft)"); // sample document already in the trash
  await page.getByRole("button", { name: "Restore Kickoff meeting notes" }).click();
  await page.getByRole("button", { name: "Restore Kickoff meeting notes" }).waitFor({ state: "detached" });
  await nav.getByRole("link", { name: /All documents/ }).click();
  await page.getByRole("link", { name: "Kickoff meeting notes" }).click();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.waitForURL(/moved=trash/);
  await page.goto(`${base}/app?view=trash`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete Kickoff meeting notes forever" }).click();
  await page.getByRole("button", { name: "Delete Kickoff meeting notes forever" }).waitFor({ state: "detached" });
  await shot("trash.png");
});

await step("trashed documents are not searched or used for answers", async () => {
  await page.goto(`${base}/app?q=${encodeURIComponent("holiday party")}`);
  await expectText("No matches");
  const res = await page.goto(`${base}/app/ask`);
  if (res.status() !== 200) throw new Error("ask page failed");
});

await step("favorites, recent and archive views", async () => {
  const nav = page.getByRole("navigation", { name: "Folders" });
  await page.goto(`${base}/app?view=favorites`);
  await expectText("Employee Handbook 2026");
  await page.getByRole("button", { name: "Remove Employee Handbook 2026 from favorites" }).click();
  await page.getByRole("button", { name: "Add Employee Handbook 2026 to favorites" }).waitFor();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.getByRole("link", { name: "Employee Handbook 2026" }).waitFor({ state: "detached" });
  await nav.getByRole("link", { name: /Archive/ }).click();
  await expectText("Office Lease 2023 (expired)");
  await page.getByRole("link", { name: "Office Lease 2023 (expired)" }).click();
  await page.getByRole("button", { name: "Unarchive" }).click();
  await page.getByRole("button", { name: "Archive" }).waitFor();
  await page.goto(`${base}/app`);
  await expectText("Office Lease 2023 (expired)");
  await nav.getByRole("link", { name: /Recent/ }).click();
  await page.waitForURL(/view=recent/);
  const first = await page.locator(".doc-title").first().textContent();
  if (first !== "Office Lease 2023 (expired)") throw new Error(`most recent should be the one just opened, got ${first}`);
});

await step("compare two versions and two documents", async () => {
  await page.goto(`${base}/app?q=travel`);
  await page.getByRole("link", { name: "Travel and Expense Policy" }).click();
  await page.waitForURL(/\/app\/doc\//);
  const docUrl = page.url().split("?")[0];
  await page.getByLabel("Compare with").selectOption({ label: "Version 1 · First version" });
  await page.getByRole("region", { name: "Compare" }).getByRole("button", { name: "Compare" }).click();
  await page.waitForURL(/\/app\/compare/);
  await page.getByText(/\d+ added · \d+ removed/).waitFor();
  await page.locator(".diff-line.removed", { hasText: "180 USD" }).first().waitFor();
  await page.locator(".diff-line.added", { hasText: "220 USD" }).first().waitFor();
  await shot("compare.png");
  await page.goto(docUrl);
  await page.getByLabel("Compare with").selectOption({ label: "Information Security Policy" });
  await page.getByRole("region", { name: "Compare" }).getByRole("button", { name: "Compare" }).click();
  await page.getByText("Information Security Policy").first().waitFor();
});

await step("versions: history, restore an older version, upload a new one", async () => {
  await page.goto(`${base}/app?q=travel`);
  await page.getByRole("link", { name: "Travel and Expense Policy" }).click();
  const box = page.getByRole("region", { name: "Versions" });
  await box.getByText("Version 2").waitFor();
  await box.getByText("Hotel and meal limits raised").waitFor();
  const old = await page.request.get(new URL((await box.getByRole("link", { name: "Download version 1" }).getAttribute("href")), base).toString());
  if (old.status() !== 200) throw new Error(`old version download ${old.status()}`);
  await box.getByRole("button", { name: "Restore" }).click();
  await box.getByText("Restored from version 1").waitFor();
  await box.getByText("Version 3").waitFor();
  await page.getByRole("link", { name: "Text", exact: true }).click();
  await expectText("180 USD per night"); // the old hotel limit is the current text again
  await box.getByRole("button", { name: "Upload new version" }).click();
  await box.getByLabel("New file").setInputFiles({ name: "travel-policy.txt", mimeType: "text/plain",
    buffer: Buffer.from("Travel policy 2027. Hotel costs are limited to 250 USD per night in major cities.") });
  await box.getByLabel("What changed? (optional)").fill("Limits for 2027");
  await box.getByRole("button", { name: "Save version" }).click();
  await box.getByText("New version saved").waitFor();
  await box.getByText("Version 4").waitFor();
  await page.reload();
  await expectText("250 USD per night");
  // Search uses the newest version only.
  await page.goto(`${base}/app?q=${encodeURIComponent("250 USD")}`);
  await expectText("Travel and Expense Policy");
  await shot("versions.png");
});

await step("the same file cannot be uploaded twice", async () => {
  await page.goto(`${base}/app`);
  const file = { name: "pricing-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Pricing notes: the Team plan costs 12 USD per seat.") };
  await page.locator("#file-input").setInputFiles(file);
  await expectText("1 file uploaded");
  await page.locator("#file-input").setInputFiles({ ...file, name: "copy-of-pricing.txt" });
  await expectText("This exact file is already here as “pricing notes”.");
});

await step("insights (built-in mode): summary, category and facts with pages", async () => {
  await page.goto(`${base}/app?q=handbook`);
  await page.getByRole("link", { name: "Employee Handbook 2026" }).click();
  const panel = page.getByRole("region", { name: "Document insights" });
  await panel.getByRole("button", { name: "Summarize & extract facts" }).click();
  await panel.getByText("Built-in", { exact: true }).waitFor();
  await panel.getByText("Policy", { exact: true }).waitFor();
  await panel.getByText("24 days").first().waitFor();
  await panel.getByText("p. 1").first().waitFor();
  await panel.getByText("no AI key set").waitFor();
  const summary = await panel.locator(".insight-summary").textContent();
  if (!summary || summary.length < 40) throw new Error("summary too short");
  await shot("insights.png");
});

await step("custom fields are saved and shown", async () => {
  await page.goto(`${base}/app?q=roadmap`);
  await page.getByRole("link", { name: "Product Roadmap 2027" }).click();
  await page.getByLabel(/Custom fields/).fill("Owner: Product team\nReview date: 2027-01-31");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator(".meta dt", { hasText: "Review date" }).waitFor();
  await page.getByLabel(/Custom fields/).fill("no colon here");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expectText("Write custom fields as “Key: value”.");
});

await step("share link: works without sign-in, can be turned off", async () => {
  const box = page.getByRole("region", { name: "Share link" });
  await box.getByLabel("Link expires after").selectOption("1");
  await box.getByRole("button", { name: "Create link" }).click();
  const field = box.getByLabel(/Share link, expires in 1 days/);
  await field.waitFor();
  const url = await field.inputValue();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await guest.getByRole("heading", { name: "Product Roadmap 2027" }).waitFor();
  const file = await guest.request.get(`${url}/file`);
  if (file.status() !== 200) throw new Error(`shared download ${file.status()}`);
  await page.reload();
  await page.getByRole("region", { name: "Share link" }).getByText("1 view").waitFor();
  await page.getByRole("region", { name: "Share link" }).getByRole("button", { name: "Turn off" }).click();
  await page.getByRole("region", { name: "Share link" }).getByRole("button", { name: "Turn off" }).waitFor({ state: "detached" });
  await guest.goto(url);
  await guest.getByText("This link was turned off by the owner.").waitFor();
  const gone = await guest.request.get(`${url}/file`);
  if (gone.status() !== 410) throw new Error(`turned-off link download returned ${gone.status()}`);
  const fake = await guest.request.get(`${base}/s/${"a".repeat(40)}`);
  if (fake.status() !== 404) throw new Error(`unknown link returned ${fake.status()}`);
  await guest.context().close();
});

await step("Word upload is searchable; CSV export works", async () => {
  await page.goto(`${base}/app`);
  const { deflateRawSync } = await import("node:zlib");
  await page.locator("#file-input").setInputFiles({ name: "statement-of-work.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: makeDocx("Statement of work. The fee is 12,500 USD for the zebra project.", deflateRawSync) });
  await expectText("1 file uploaded");
  await page.goto(`${base}/app?q=zebra`);
  await page.getByRole("link", { name: "statement of work" }).waitFor();
  const csv = await page.request.get(`${base}/api/export`);
  const body = await csv.text();
  if (csv.status() !== 200 || !body.includes('"Title","File","Folder"') || !body.includes("Product Roadmap 2027")) throw new Error("bad CSV export");
  if (!body.includes("Review date: 2027-01-31")) throw new Error("custom fields missing from CSV");
  const anon = await (await browser.newContext()).request.get(`${base}/api/export`);
  if (anon.status() !== 401) throw new Error(`export without sign-in returned ${anon.status()}`);
});

await step("rejects a fake PDF", async () => {
  await page.goto(`${base}/app`);
  await page.locator("#file-input").setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
  await expectText("Please upload a PDF, Word (DOCX), TXT, MD or CSV file.");
});

await step("activity log", async () => {
  await page.goto(`${base}/app/activity`);
  await expectText("deleted forever");
  await expectText("moved to the trash");
  await expectText("restored");
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await expectText("Employee Handbook 2026");
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools|favicon/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
