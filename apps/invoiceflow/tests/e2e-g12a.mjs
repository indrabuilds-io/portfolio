// InvoiceFlow G12a: currency per client and invoice (never converted), invoice templates, one payment split across invoices.
// Usage: node tests/e2e-g12a.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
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
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "invoiceflow-g12a-fail.png"), fullPage: true }).catch(() => {}); }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'invoiceflow' and w.is_demo order by w.created_at desc limit 1`;
const [eu] = await db`select id from iv_clients where workspace_id = ${ws.id} and name = 'Atelier Nord GmbH'`;
const euInvoices = await db`select id, number from iv_invoices where client_id = ${eu.id} order by number`;

await step("invoice list: euro rows in euros, owed total per currency (never converted)", async () => {
  await page.goto(`${base}/app/invoices`, { waitUntil: "networkidle" });
  const rows = (await page.locator("tbody tr", { hasText: "Atelier Nord GmbH" }).allInnerTexts()).join(" | ");
  must(rows.includes("€2,142.00"), `euro rows: ${rows}`); // 1,800 + 19% tax
  const sub = await page.getByText(/still owed/).first().innerText();
  must(/\$[\d,.]+ \+ €3,272\.50 still owed/.test(sub), `header: ${sub}`);
});

await step("overview: headline in the business currency, euro amount listed beside it", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  const out = await page.locator(".stat", { hasText: "Outstanding" }).innerText();
  must(/also €3,272\.50/.test(out), `outstanding card: ${out}`);
});

await step("invoice page shows euros", async () => {
  await page.goto(`${base}/app/invoices/${euInvoices[0].id}`, { waitUntil: "networkidle" });
  await page.getByText("€2,142.00").first().waitFor();
});

await step("a client's currency carries to a new invoice, and the editor keeps it", async () => {
  await page.goto(`${base}/app/clients/${eu.id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New invoice" }).click();
  await page.waitForURL(/\/app\/invoices\/[0-9a-f-]{36}$/);
  must((await page.getByLabel("Currency", { exact: true }).inputValue()) === "EUR", "EUR prefilled");
  const id = page.url().split("/").pop();
  must((await db`select currency from iv_invoices where id = ${id}`)[0].currency === "EUR", "saved as EUR");
});

await step("an unknown currency is refused when saving a draft", async () => {
  await page.getByLabel("Currency", { exact: true }).fill("XYZ");
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await page.getByText("That currency code is not recognised").waitFor();
});

await step("save an invoice as a template, then start a new invoice from it", async () => {
  const [inv] = await db`select id from iv_invoices where workspace_id = ${ws.id} and kind = 'invoice' and base = 'sent' and currency = 'USD' order by number limit 1`;
  await page.goto(`${base}/app/invoices/${inv.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Template name").fill("Website sprint");
  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByText("Template saved").waitFor();
  await page.getByLabel("Template name").fill("website SPRINT");
  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByRole("alert").filter({ hasText: "already exists" }).waitFor();
  const lines = await db`select description from iv_lines where invoice_id = ${inv.id} order by position`;
  await page.goto(`${base}/app/invoices`, { waitUntil: "networkidle" });
  await page.getByText("From template", { exact: true }).click();
  await page.getByLabel("Client for Website sprint").selectOption({ label: "Atelier Nord GmbH (EUR)" });
  await page.locator("[aria-label=\"Invoice templates\"] div.stack", { hasText: "Website sprint" }).getByRole("button", { name: "Use" }).click();
  await page.waitForURL(/\/app\/invoices\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop();
  const [made] = await db`select currency, client_id, base from iv_invoices where id = ${id}`;
  const madeLines = await db`select description from iv_lines where invoice_id = ${id} order by position`;
  must(made.base === "draft" && made.client_id === eu.id && made.currency === "EUR", JSON.stringify(made));
  must(madeLines.map((l) => l.description).join("|") === lines.map((l) => l.description).join("|"), "same lines");
});

await step("one payment across two euro invoices: split oldest first, then recorded as one receipt", async () => {
  await page.goto(`${base}/app/clients/${eu.id}`, { waitUntil: "networkidle" });
  const box = page.getByRole("region", { name: "One payment, several invoices" });
  await box.getByLabel("Amount received").fill("2500");
  await box.getByRole("button", { name: "Split oldest first" }).click();
  const first = await db`select number from iv_invoices where id = ${euInvoices[0].id}`;
  const label0 = await box.locator("tbody tr").first().locator("td").first().innerText();
  must(label0.includes(String(first[0].number)), `oldest first: ${label0}`);
  must((await box.locator("tbody tr").first().locator("input[inputmode=decimal]").inputValue()) === "2142.00", "first gets its full 2,142.00");
  must((await box.locator("tbody tr").nth(1).locator("input[inputmode=decimal]").inputValue()) === "358.00", "rest on the second");
  await box.getByText("€2,500.00 of €2,500.00 assigned").waitFor();
  await box.getByRole("button", { name: "Record payment" }).click();
  await box.getByText("Payment recorded on 2 invoices").waitFor();
  const [r] = await db`select amount_cents, currency from iv_receipts where client_id = ${eu.id}`;
  must(r.amount_cents === 250000 && r.currency === "EUR", JSON.stringify(r));
  const pays = await db`select invoice_id, amount_cents from iv_payments where receipt_id is not null and invoice_id = any(${euInvoices.map((i) => i.id)}::uuid[]) order by amount_cents desc`;
  must(pays.map((p) => p.amount_cents).join() === "214200,35800", pays.map((p) => p.amount_cents).join());
  await page.goto(`${base}/app/invoices/${euInvoices[0].id}`, { waitUntil: "networkidle" });
  await page.getByText("Paid in full").first().waitFor();
});

await step("a split that does not add up, or overpays an invoice, is refused", async () => {
  await page.goto(`${base}/app/clients/${eu.id}`, { waitUntil: "networkidle" });
  const box = page.getByRole("region", { name: "One payment, several invoices" });
  await box.getByLabel("Amount received").fill("100");
  const rows = box.locator("tbody tr");
  must((await rows.count()) === 1, "only the part-paid invoice is still open");
  await rows.first().locator("input[inputmode=decimal]").fill("90");
  await box.getByRole("button", { name: "Record payment" }).click();
  await box.getByRole("alert").filter({ hasText: "add up to 90.00, but the payment is 100.00" }).waitFor();
  await box.getByLabel("Amount received").fill("9000");
  await rows.first().locator("input[inputmode=decimal]").fill("9000");
  await box.getByRole("button", { name: "Record payment" }).click();
  await box.getByRole("alert").filter({ hasText: "more than that invoice still owes" }).waitFor();
  const [{ n }] = await db`select count(*)::int as n from iv_receipts where client_id = ${eu.id}`;
  must(n === 1, `still one receipt, got ${n}`);
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
