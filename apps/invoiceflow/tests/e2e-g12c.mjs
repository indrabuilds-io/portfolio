// InvoiceFlow G12c: read a supplier's bill (PDF with text, or .txt) into a proposed expense that a person checks and saves.
// Usage: node tests/e2e-g12c.mjs [baseUrl]   (dev server running via scripts/dev.mjs; without an AI key the built-in reader is used)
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "invoiceflow-g12c-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const poll = async (q, ok, what) => { for (let i = 0; i < 60; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'invoiceflow' and w.is_demo order by w.created_at desc limit 1`;
const read = async (file) => {
  await page.goto(`${base}/app/expenses`, { waitUntil: "networkidle" });
  await page.getByLabel("Bill file").setInputFiles(file);
  await page.getByRole("button", { name: "Read a bill" }).click();
};
const yday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
const [y, m, d] = yday.split("-");

await step("a text bill fills the expense form; nothing is saved until Add expense", async () => {
  const before = (await db`select count(*)::int as n from iv_expenses where workspace_id = ${ws.id}`)[0].n;
  await read({ name: "hosting.txt", mimeType: "text/plain", buffer: Buffer.from(
    `Northwind Hosting Ltd\n12 Harbour Road, Leeds\nINVOICE\nInvoice No: NW-2026-0417\nInvoice date: ${d}/${m}/${y}\nSubtotal 100.00\nTax 20.00\nTotal due $120.00\n`) });
  const box = page.getByRole("status", { name: "What was read" });
  await box.getByText("Read by the built-in reader").waitFor();
  await box.getByText(/Vendor: Northwind Hosting Ltd · Bill no\. NW-2026-0417/).waitFor();
  must((await page.getByLabel("Expense amount").inputValue()) === "120.00", "amount prefilled");
  must((await page.getByLabel("Expense date").inputValue()) === yday, "date prefilled");
  must((await page.getByLabel("Expense note").inputValue()).startsWith("Bill NW-2026-0417, tax $20.00"), await page.getByLabel("Expense note").inputValue());
  must((await db`select count(*)::int as n from iv_expenses where workspace_id = ${ws.id}`)[0].n === before, "not saved yet");
  await page.getByLabel("Category").selectOption("Software");
  await page.getByRole("button", { name: "Add expense" }).click();
  const [e] = await poll(() => db`select vendor, amount_cents, to_char(spent_on, 'YYYY-MM-DD') as d, category from iv_expenses where workspace_id = ${ws.id} and vendor = 'Northwind Hosting Ltd'`, (r) => r.length === 1, "saved");
  must(e.amount_cents === 12000 && e.d === yday && e.category === "Software", JSON.stringify(e));
});

await step("a bill in another currency leaves the amount for the person to enter, and says why", async () => {
  await read({ name: "eu.txt", mimeType: "text/plain", buffer: Buffer.from(`Atelier Lumen SARL\nDate: ${yday}\nGrand total € 1.234,50\n`) });
  await page.getByText("This bill is in EUR. Expenses are kept in USD").waitFor();
  must((await page.getByLabel("Expense amount").inputValue()) === "", "amount left empty");
  must((await page.getByLabel("Expense note").inputValue()).includes("billed €1,234.50"), "original amount kept in the note");
});

await step("a PDF with a text layer is read (an invoice PDF made by this app)", async () => {
  const [inv] = await db`select id from iv_invoices where workspace_id = ${ws.id} and kind = 'invoice' and base = 'sent' and currency = 'USD' order by number limit 1`;
  const pdf = await (await page.request.get(`${base}/api/pdf/${inv.id}`)).body();
  must(pdf.subarray(0, 4).toString() === "%PDF", "got a pdf");
  await read({ name: "bill.pdf", mimeType: "application/pdf", buffer: pdf });
  const box = page.getByRole("status", { name: "What was read" });
  await box.getByText(/Total: \$/).waitFor();
  // The bill's total (not "Amount due", which is 0.00 on a paid invoice).
  const [{ cents }] = await db`select round(sum(qty * unit_cents * (1 + tax_rate / 100)))::int as cents from iv_lines where invoice_id = ${inv.id}`;
  const got = await page.getByLabel("Expense amount").inputValue();
  must(got === (cents / 100).toFixed(2), `amount ${got} vs invoice total ${(cents / 100).toFixed(2)}`);
});

await step("missing values are listed; wrong file types and scans are refused with a reason", async () => {
  await read({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("INVOICE\nthank you\n") });
  await page.getByText("Not found: vendor, date, total. Fill these in below.").waitFor();
  await read({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]) });
  await page.getByRole("alert").filter({ hasText: "Photos and scans cannot be read yet" }).waitFor();
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
