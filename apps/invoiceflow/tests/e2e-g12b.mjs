// InvoiceFlow G12b: bank statement matching (reconciliation), date-range reports with CSV export, invoice and outstanding summaries.
// Usage: node tests/e2e-g12b.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9808";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "invoiceflow-g12b-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'invoiceflow' and w.is_demo order by w.created_at desc limit 1`;
const line = async (text) => (await db`select * from iv_bank_lines where workspace_id = ${ws.id} and description like ${text} limit 1`)[0];
const table = () => page.getByRole("table", { name: "Statement lines" });

await step("bank: demo statement shows 3 lines to match, each with a reason", async () => {
  await page.goto(`${base}/app/bank`, { waitUntil: "networkidle" });
  must((await table().locator("tbody tr").count()) === 3, `3 open lines, got ${await table().locator("tbody tr").count()}`);
  await table().locator("tr", { hasText: "FASTER PAYMENT" }).getByRole("button", { name: /^Match payment on INV-/ }).waitFor();
  await table().locator("tr", { hasText: "FASTER PAYMENT" }).getByText(/Same amount, recorded the same day/).waitFor();
  await table().locator("tr", { hasText: "INTEREST PAID" }).getByText("No match found").waitFor();
});

await step("match an already-recorded payment (no new payment is created)", async () => {
  const before = (await db`select count(*)::int as n from iv_payments where workspace_id = ${ws.id}`)[0].n;
  await table().locator("tr", { hasText: "FASTER PAYMENT" }).getByRole("button", { name: /^Match payment on INV-/ }).click();
  const l = await poll(() => line("FASTER PAYMENT%"), (r) => r.status === "matched", "line matched");
  must(l.payment_id, "linked to a payment");
  must((await db`select count(*)::int as n from iv_payments where workspace_id = ${ws.id}`)[0].n === before, "no extra payment");
});

await step("record a part payment on the invoice named in the bank text", async () => {
  await page.goto(`${base}/app/bank`, { waitUntil: "networkidle" });
  const row = table().locator("tr", { hasText: " PART" });
  const btn = row.getByRole("button", { name: /^Record on INV-/ });
  const label = (await btn.innerText()).replace("Record on ", "").trim();
  await row.getByText(/is in the text/).waitFor();
  await btn.click();
  const l = await poll(() => line("% PART"), (r) => r.status === "matched", "line matched");
  const [p] = await db`select p.amount_cents, to_char(p.paid_on, 'YYYY-MM-DD') as paid_on, i.number from iv_payments p join iv_invoices i on i.id = p.invoice_id where p.id = ${l.payment_id}`;
  must(p.amount_cents === 10000 && p.paid_on === new Date(l.booked_on).toISOString().slice(0, 10), JSON.stringify(p));
  must(label.endsWith(String(p.number).padStart(4, "0")), `${label} vs ${p.number}`);
});

await step("ignore bank interest; undo puts a line back to match", async () => {
  await page.goto(`${base}/app/bank`, { waitUntil: "networkidle" });
  await table().locator("tr", { hasText: "INTEREST PAID" }).getByRole("button", { name: /^Not a client payment:/ }).click();
  await poll(() => line("INTEREST PAID"), (r) => r.status === "ignored", "ignored");
  await page.goto(`${base}/app/bank?show=matched`, { waitUntil: "networkidle" });
  await table().locator("tr", { hasText: "FASTER PAYMENT" }).getByRole("button", { name: /^Undo:/ }).click();
  const l = await poll(() => line("FASTER PAYMENT%"), (r) => r.status === "open", "reopened");
  must(l.payment_id === null, "link removed (the payment itself stays)");
});

await step("import a statement: money in only, duplicates skipped on a second import", async () => {
  const [inv] = await db`select i.id, i.number from iv_invoices i where i.workspace_id = ${ws.id} and i.kind = 'invoice' and i.base = 'sent' and i.currency = 'USD'
    and not exists (select 1 from iv_payments p where p.invoice_id = i.id) order by i.number limit 1`;
  const csv = `Date;Details;Paid out;Paid in\n${new Date().toISOString().slice(8, 10)}.${new Date().toISOString().slice(5, 7)}.${new Date().toISOString().slice(0, 4)};Invoice ${inv.number} thanks;;"50,00"\n01.11.2026;Office rent;900,00;\n`;
  await page.goto(`${base}/app/bank`, { waitUntil: "networkidle" });
  const file = { name: "nov.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };
  await page.getByLabel("Bank statement CSV").setInputFiles(file);
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByText("1 new line added").waitFor();
  await table().locator("tr", { hasText: `Invoice ${inv.number} thanks` }).getByRole("button", { name: /^Record on INV-/ }).waitFor();
  await page.getByLabel("Bank statement CSV").setInputFiles(file);
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByText("0 new lines added · 1 already imported").waitFor();
});

await step("a bad file is refused with a reason", async () => {
  await page.getByLabel("Bank statement CSV").setInputFiles({ name: "x.csv", mimeType: "text/csv", buffer: Buffer.from("When,What\n1,2\n") });
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByRole("alert").filter({ hasText: "No date column found" }).waitFor();
});

await step("reports: a date range shows invoices issued, payments received and what is owed, per currency", async () => {
  const from = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  await page.goto(`${base}/app/reports?from=${from}&to=${to}`, { waitUntil: "networkidle" });
  const sum = page.getByRole("region", { name: "Invoice summary" });
  await sum.getByRole("cell", { name: "EUR", exact: true }).waitFor();
  await sum.getByRole("cell", { name: "USD", exact: true }).waitFor();
  const out = page.getByRole("region", { name: "Outstanding summary" });
  await out.getByText("60+ days late").first().waitFor();
  await out.getByText(/Largest: /).first().waitFor();
  await page.goto(`${base}/app/reports?from=${to}&to=${from}`, { waitUntil: "networkidle" });
  await page.getByText("The dates were the wrong way round").waitFor();
});

await step("report CSV downloads match the range and are spreadsheet-safe", async () => {
  const from = "2000-01-01";
  const to = new Date().toISOString().slice(0, 10);
  const res = await page.request.get(`${base}/api/report?kind=invoices&from=${from}&to=${to}`);
  must(res.ok() && /text\/csv/.test(res.headers()["content-type"]), "csv");
  const text = await res.text();
  const lines = text.trim().split("\r\n");
  must(lines[0].includes('"Invoice","Client","Issued","Due","Status","Total","Paid","Owed","Currency"'), lines[0]);
  const [{ n }] = await db`select count(*)::int as n from iv_invoices where workspace_id = ${ws.id} and kind = 'invoice' and base = 'sent'`;
  must(lines.length - 1 === n, `rows ${lines.length - 1} vs sent invoices ${n}`);
  const pay = (await (await page.request.get(`${base}/api/report?kind=payments&from=${from}&to=${to}`)).text()).trim().split("\r\n");
  const [{ p }] = await db`select count(*)::int as p from iv_payments where workspace_id = ${ws.id} and paid_on between ${from} and ${to}`;
  must(pay.length - 1 === p, `payment rows ${pay.length - 1} vs payments ${p}`);
  const anon = await (await browser.newContext()).request.get(`${base}/api/report?kind=invoices`);
  must(anon.status() === 401, `signed-out download refused, got ${anon.status()}`);
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
