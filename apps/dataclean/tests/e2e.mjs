// DataClean Studio end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const base = process.argv[2] ?? "http://localhost:9807";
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

const shot = (name) => page.screenshot({ path: path.join(shots, name), caret: "initial" });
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
const see = (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
const apply = async (before) => {
  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Apply this step" }).click();
  await page.waitForFunction((n) => document.querySelectorAll(".recipe li").length > n, before);
};
const score = async () => Number(await page.getByRole("region", { name: "Data quality" }).locator(".q-score").textContent());
let firstScore = 0;
let customerId = "";
const fix = async (title) => {
  const card = page.locator(".sugg", { hasText: title });
  const before = await page.locator(".recipe li").count();
  await card.getByRole("link", { name: /^Preview/ }).click();
  await apply(before);
};

await step("landing page", async () => {
  await page.goto(base);
  await see("Clean messy data");
  await shot("landing.png");
});

await step("demo shows sample datasets", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Customer list");
  await see("EU orders");
  await shot("datasets.png");
});

await step("open a messy dataset: problems are found", async () => {
  await page.getByRole("link", { name: /Customer list/ }).click();
  await page.waitForURL(/\/app\/d\//);
  await see("duplicate rows");
  await see("numbers stored as text");
  await see("dates in mixed formats");
  await shot("studio-before.png");
});

await step("safe preview: before and after, nothing changes until applied", async () => {
  firstScore = await score();
  if (!(firstScore > 0 && firstScore < 100)) throw new Error(`odd quality score ${firstScore}`);
  await page.locator(".meaning", { hasText: "Email address" }).first().waitFor();
  await page.locator(".sugg", { hasText: "dates in mixed formats" }).getByRole("link", { name: /^Preview/ }).click();
  const pv = page.getByRole("region", { name: "Preview" });
  await pv.getByText(/^This step changes \d+ cells? in \d+ rows?\.$/).waitFor();
  await pv.getByText("nothing has changed yet").waitFor();
  const after = await pv.locator("td.pv-after").first().textContent();
  if (!/^\d{4}-\d\d-\d\d$/.test(after)) throw new Error(`preview after value: ${after}`);
  await shot("preview.png");
  await pv.getByRole("link", { name: "Cancel" }).click();
  await pv.waitFor({ state: "detached" });
  if ((await page.locator(".recipe li").count()) !== 0) throw new Error("cancel changed the recipe");
  // A removal preview lists the rows that would go.
  await page.locator(".sugg", { hasText: "duplicate rows" }).getByRole("link", { name: /^Preview/ }).click();
  await page.getByRole("table", { name: "Rows to remove" }).waitFor();
  await page.getByRole("region", { name: "Preview" }).getByRole("link", { name: "Cancel" }).click();
});

await step("one-click fixes clean the data", async () => {
  for (const t of ["duplicate rows", "numbers stored as text", "dates in mixed formats", "extra spaces", "empty row"]) await fix(t);
  await fix("emails in mixed case");
  await fix("Check “Email” for invalid emails");
  if (await page.locator(".sugg", { hasText: "duplicate rows" }).count()) throw new Error("duplicates still suggested");
  await see("Rows with problems");
  if (!((await score()) > firstScore)) throw new Error("quality score did not go up");
  await shot("studio-after.png");
});

await step("problem rows filter shows bad emails in red", async () => {
  await page.getByRole("link", { name: /Rows with problems/ }).click();
  await page.waitForURL(/problems=1/);
  if ((await page.locator("td.bad").count()) === 0) throw new Error("no invalid cells highlighted");
  await page.getByRole("link", { name: "All rows" }).click();
});

await step("undo a step restores the data", async () => {
  const before = await page.locator(".recipe li").count();
  await page.getByRole("button", { name: /Undo step 1:/ }).click();
  await page.waitForFunction((n) => document.querySelectorAll(".recipe li").length === n - 1, before);
  await see("duplicate rows");
});

await step("build a step by hand: rename a column", async () => {
  await page.getByText("Add a step by hand").click();
  await page.getByLabel("Kind of step").selectOption("rename");
  await page.getByLabel("Column", { exact: true }).selectOption("Lifetime spend");
  await page.getByLabel("New column name").fill("Spend USD");
  const before = await page.locator(".recipe li").count();
  await page.getByRole("button", { name: "Preview step" }).click();
  await page.getByRole("region", { name: "Preview" }).getByText("This step renames “Lifetime spend” to “Spend USD”.").waitFor();
  await apply(before);
  await page.getByRole("columnheader", { name: "Spend USD" }).waitFor();
});

await step("plain English becomes a previewed step", async () => {
  const box = page.getByRole("textbox", { name: "Describe a change" });
  await box.fill("make it nice");
  await box.press("Enter");
  await page.getByRole("alert").filter({ hasText: "did not understand" }).waitFor();
  await page.getByRole("textbox", { name: "Describe a change" }).fill("make city uppercase");
  await page.getByRole("textbox", { name: "Describe a change" }).press("Enter");
  const pv = page.getByRole("region", { name: "Preview" });
  await pv.getByRole("heading", { name: "UPPERCASE “City”" }).waitFor();
  await pv.getByText("Understood by the built-in reader.").waitFor();
  const before = await page.locator(".recipe li").count();
  await apply(before);
  await page.getByRole("cell", { name: "LONDON" }).first().waitFor();
});

await step("processing report: page and download", async () => {
  await page.getByRole("link", { name: "Report" }).first().click();
  await see("Processing report: Customer list");
  await page.getByRole("region", { name: "Steps" }).getByText("Rename “Lifetime spend” to “Spend USD”").waitFor();
  await page.getByRole("region", { name: "Columns" }).getByText("Email address").first().waitFor();
  await shot("report.png");
  const id = page.url().split("/app/d/")[1].split("/")[0];
  customerId = id;
  const md = await (await page.request.get(`${base}/api/report/${id}`)).text();
  if (!md.startsWith("# Processing report: Customer list") || !/Quality score: \d+ before, \d+ after/.test(md)) throw new Error("report download wrong");
  const anon = await (await browser.newContext()).request.get(`${base}/api/report/${id}`);
  if (anon.status() !== 401) throw new Error(`report without sign-in returned ${anon.status()}`);
  await page.goto(`${base}/app/d/${id}`);
});

await step("saved recipe: save one, use another on next month's file", async () => {
  await page.getByLabel("Recipe name").fill("My customer clean-up");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await page.getByRole("button", { name: "Use recipe My customer clean-up" }).or(page.getByRole("link", { name: "Use recipe My customer clean-up" })).waitFor();
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /New sign-ups \(April\)/ }).click();
  await page.waitForURL(/\/app\/d\//);
  await page.getByRole("link", { name: "Use recipe Customer export clean-up" }).click();
  const panel = page.getByRole("region", { name: "Use recipe" });
  await panel.getByText("Name → name").waitFor();
  await panel.getByText("Lifetime spend: not in this file").waitFor();
  await panel.getByText("Skipped: Clean numbers in “Lifetime spend” (column not found)").waitFor();
  await panel.getByText(/Adds 7 steps, skips 1\./).waitFor();
  await shot("recipe.png");
  await panel.getByRole("button", { name: "Apply recipe" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".recipe li").length === 7);
  if (await page.locator(".recipe li.err").count()) throw new Error("a recipe step failed");
});


await step("export clean CSV and Excel", async () => {
  const id = customerId;
  const csv = await (await page.request.get(`${base}/api/export/${id}?format=csv`)).text();
  if (!csv.includes("Spend USD") || csv.includes("$")) throw new Error("CSV not cleaned");
  const xlsx = await (await page.request.get(`${base}/api/export/${id}?format=xlsx`)).body();
  if (xlsx.readUInt32LE(0) !== 0x04034b50) throw new Error("not an xlsx zip");
  // Find the sheet inside the zip and check the renamed header is there.
  const at = xlsx.indexOf("xl/worksheets/sheet1.xml");
  const comp = xlsx.readUInt32LE(at - 30 + 18);
  const sheet = inflateRawSync(xlsx.subarray(at + 24, at + 24 + comp)).toString("utf8");
  if (!sheet.includes("Spend USD")) throw new Error("xlsx missing header");
  const anon = await (await browser.newContext()).request.get(`${base}/api/export/${id}?format=csv`);
  if (anon.status() !== 401) throw new Error(`export without sign-in returned ${anon.status()}`);
});

await step("upload a semicolon CSV with a formula cell", async () => {
  await page.goto(`${base}/app`);
  await page.locator("#file").setInputFiles({
    name: "eu-leads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Name;Email;Budget\n Zoë ;ZOE@Example.com;\"1.234,50\"\nMax;max@example;=HYPERLINK(\"x\")\n"),
  });
  await page.waitForURL(/\/app\/d\//);
  if ((await page.getByLabel("Dataset name").inputValue()) !== "eu leads") throw new Error("dataset not named from the file");
  await page.getByRole("columnheader", { name: "Budget" }).waitFor();
  const id = page.url().split("/app/d/")[1];
  const csv = await (await page.request.get(`${base}/api/export/${id}?format=csv`)).text();
  if (!csv.includes("'=HYPERLINK")) throw new Error("formula not neutralised in export");
});

await step("rejects unsupported files", async () => {
  await page.goto(`${base}/app`);
  await page.locator("#file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]) });
  await see("Please upload a CSV, TSV or Excel (.xlsx) file.");
});

await step("excel sample: comma decimals and Excel dates", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /EU orders/ }).click();
  await see("looks like Excel date numbers");
  await fix("looks like Excel date numbers");
  await fix("numbers stored as text");
  await page.getByRole("cell", { name: /^2024-\d\d-\d\d$/ }).first().waitFor();
});

await step("signed-out visitor cannot open datasets", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await see("Your datasets");
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
