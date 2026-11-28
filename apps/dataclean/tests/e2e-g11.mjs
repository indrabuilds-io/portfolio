// DataClean G11: manual column mapping, filter by column/value, timestamped history (+ restore),
// schema change between two uploads, larger files uploaded in parts.
// Usage: node tests/e2e-g11.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9807";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "dataclean-g11-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'dataclean' and w.is_demo order by w.created_at desc limit 1`;
const ds = async (name) => (await db`select * from dc_datasets where workspace_id = ${ws.id} and name = ${name}`)[0];
const customers = await ds("Customer list");
const april = await ds("New sign-ups (April)");

await step("history: demo shows the upload and a step with UTC times to the second", async () => {
  const eu = await ds("EU orders");
  await page.goto(`${base}/app/d/${eu.id}/history`, { waitUntil: "networkidle" });
  const rows = page.getByRole("table", { name: "History" }).locator("tbody tr");
  must((await rows.count()) === 2, `2 entries, got ${await rows.count()}`);
  await rows.first().getByText("Added a step").waitFor();
  await rows.last().getByText("Uploaded").waitFor();
  must(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test((await rows.first().locator("time").innerText()).trim()), "timestamp to the second");
  await rows.first().getByText("Current").waitFor();
});

let filtered = 0;
await step("filter by column/value narrows the grid, ignoring capitals", async () => {
  await page.goto(`${base}/app/d/${customers.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Filter column").selectOption("Plan");
  await page.getByLabel("Filter test").selectOption("equals");
  await page.getByLabel("Filter value").fill("pro");
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.waitForURL(/fcol=Plan/);
  const plans = await page.locator("table.data tbody tr").evaluateAll((trs) => trs.map((tr) => tr.children[5]?.textContent?.trim().toLowerCase()));
  must(plans.length > 0 && plans.every((p) => p === "pro"), `only Pro rows: ${plans.slice(0, 5)}`);
  filtered = Number((await page.getByText(/rows · page/).innerText()).replace(/[^\d].*$/, ""));
  must(filtered > 0 && filtered < customers.rows.length, `filtered count ${filtered}`);
});

await step("keep only the filtered rows: previewed first, then a step (and a history line)", async () => {
  await page.getByRole("link", { name: "Keep only these rows…" }).click();
  await page.getByText(/rows? will be removed|removed/i).first().waitFor();
  await page.getByRole("button", { name: /^Apply/ }).click();
  await poll(() => ds("Customer list"), (d) => d.steps.some((s) => s.op === "filter" && s.col === "Plan" && s.test === "equals"), "filter step saved");
  await page.goto(`${base}/app/d/${customers.id}/history`, { waitUntil: "networkidle" });
  await page.getByRole("table", { name: "History" }).locator("tbody tr").first().getByText("Keep rows where “Plan” is exactly “pro”").waitFor();
});

await step("manual mapping: rename, reorder, leave out and add a column in one step", async () => {
  await page.goto(`${base}/app/d/${customers.id}/map`, { waitUntil: "networkidle" });
  const headers = (await ds("Customer list")).headers;
  const iEmail = headers.indexOf("Email"), iName = headers.indexOf("Name");
  await page.getByLabel(`Output name, row ${iEmail + 1}`).fill("Email address");
  await page.getByLabel(`Order of row ${iEmail + 1}`).fill("1");
  for (let i = 0; i < headers.length; i++) if (i !== iEmail && i !== iName) await page.getByLabel(`Source for row ${i + 1}`).selectOption("__skip");
  // Re-use one left-out row as a brand-new empty column.
  const spare = headers.findIndex((_, i) => i !== iEmail && i !== iName);
  await page.getByLabel(`Output name, row ${spare + 1}`).fill("Account owner");
  await page.getByLabel(`Source for row ${spare + 1}`).selectOption("__empty");
  await page.getByLabel(`Order of row ${spare + 1}`).fill("99");
  await page.getByRole("button", { name: "Apply mapping" }).click();
  await page.waitForURL(new RegExp(`/app/d/${customers.id}$`));
  const ths = await page.locator("table.data thead th").allInnerTexts();
  must(ths.slice(1).join("|") === "Email address|Name|Account owner", `headers ${ths.slice(1).join("|")}`);
  await page.getByText(/Map columns: 3 kept in order, 1 renamed, 1 added empty/).waitFor();
});

await step("mapping refuses two output columns with the same name", async () => {
  await page.goto(`${base}/app/d/${customers.id}/map`, { waitUntil: "networkidle" });
  await page.getByLabel("Output name, row 2").fill("email ADDRESS");
  await page.getByRole("button", { name: "Apply mapping" }).click();
  await page.getByRole("alert").filter({ hasText: "Two columns would be called" }).waitFor();
});

await step("restore an earlier point from history (and that is logged too)", async () => {
  await page.goto(`${base}/app/d/${customers.id}/history`, { waitUntil: "networkidle" });
  const upload = page.getByRole("table", { name: "History" }).locator("tbody tr").last();
  await upload.getByRole("button", { name: /^Restore to / }).click();
  await page.waitForURL(/restored=1/);
  await poll(() => ds("Customer list"), (d) => d.steps.length === 0, "steps back to none");
  await page.getByRole("table", { name: "History" }).locator("tbody tr").first().getByText("Restored an earlier point").waitFor();
});

await step("mapping to a typed target suggests matches (same name, lowercase, synonyms)", async () => {
  await page.goto(`${base}/app/d/${april.id}/map?targets=${encodeURIComponent("Name, E-mail, Mobile, Joined")}`, { waitUntil: "networkidle" });
  await page.getByText(/3 of 4 target columns matched/).waitFor();
  must((await page.getByLabel("Source for row 1").inputValue()) === "name", "Name ← name");
  must((await page.getByLabel("Source for row 2").inputValue()) === "Email", "E-mail ← Email");
  must((await page.getByLabel("Source for row 3").inputValue()) === "__empty", "Mobile has no source");
});

await step("compare two uploads: removed, probably renamed and same columns", async () => {
  await page.goto(`${base}/app/d/${april.id}/compare?with=${customers.id}`, { waitUntil: "networkidle" });
  const t = page.getByRole("region", { name: "Column changes" });
  await t.locator("tr", { hasText: "Lifetime spend" }).getByText(/Removed|Added/).waitFor();
  await t.locator("tr", { hasText: "→" }).first().waitFor(); // name ↔ Name
  await page.getByRole("region", { name: "Summary" }).getByText(/probably renamed/).waitFor();
  await page.getByRole("link", { name: "Map the newer file to the older columns" }).click();
  await page.waitForURL(/\/map\?targets=/);
  await page.getByText(/target columns matched/).waitFor();
});

await step("big file goes up in parts with progress, then opens", async () => {
  const head = "Customer ID,Name,Email,City,Plan,Amount\n";
  const line = (i) => `C${String(i).padStart(6, "0")},Person ${i},p${i}@example.com,City ${i % 50},${["Free", "Pro", "Team"][i % 3]},${(i % 997) + 0.5}\n`;
  let csv = head;
  for (let i = 0; csv.length < 3.3 * 1024 * 1024; i++) csv += line(i);
  const rows = csv.trim().split("\n").length - 1;
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  await page.locator("#file").setInputFiles({ name: "big-export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByText(/Uploading part \d of 4/).first().waitFor({ timeout: 20000 });
  await page.waitForURL(/\/app\/d\/[0-9a-f-]{36}$/, { timeout: 120000 });
  await page.getByText(`${rows.toLocaleString("en")} rows`).first().waitFor({ timeout: 60000 });
  const [left] = await db`select count(*)::int as n from dc_upload_parts where workspace_id = ${ws.id}`;
  must(left.n === 0, "parts cleaned up");
  const id = page.url().split("/").pop();
  const [h] = await db`select detail from dc_history where dataset_id = ${id} and kind = 'upload'`;
  must(/in parts/.test(h.detail), h.detail);
});

await step("downloads are logged in history", async () => {
  const res = await page.request.get(`${base}/api/export/${april.id}?format=csv`);
  must(res.ok(), "csv download");
  const [h] = await db`select kind, detail from dc_history where dataset_id = ${april.id} order by id desc limit 1`;
  must(h.kind === "export" && /^CSV · /.test(h.detail), `${h.kind} ${h.detail}`);
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
