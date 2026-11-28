// StockPilot G10: product variants, barcode field + scan/lookup, demand trend.
// Usage: node tests/e2e-g10.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9806";
const db = postgres(`postgres://postgres:postgres@127.0.0.1:${Number(new URL(base).port) + 1000}/postgres`, { max: 1, onnotice: () => {} });
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[14]/.test(m.text()) && errors.push(m.text()));
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "stockpilot-g10-fail.png"), fullPage: true }).catch(() => {}); }
};
const poll = async (q, ok, what) => { for (let i = 0; i < 40; i++) { const r = await q(); if (ok(r)) return r; await page.waitForTimeout(250); } throw new Error(what); };
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select w.id from core_workspaces w where w.app = 'stockpilot' and w.is_demo order by w.created_at desc limit 1`;
const prod = async (sku) => (await db`select * from sp_products where workspace_id = ${ws.id} and sku = ${sku}`)[0];

await step("demo T-shirt shows as a group with its size variants indented under it", async () => {
  await page.goto(`${base}/app/products?q=Barista`, { waitUntil: "networkidle" });
  const rows = page.locator("tbody tr");
  must((await rows.count()) === 4, `expected group + 3 sizes, got ${await rows.count()}`);
  await rows.first().getByText("Group", { exact: true }).waitFor();
  must((await page.locator("tr.variant-row").count()) === 3, "three indented variant rows");
  await page.locator("tr.variant-row").first().getByRole("link", { name: "S", exact: true }).waitFor();
});

await step("group page adds up its variants and hides stock corrections", async () => {
  const tee = await prod("TEE-BARISTA");
  await page.goto(`${base}/app/products/${tee.id}`, { waitUntil: "networkidle" });
  await page.getByText("Group of 3 variants").waitFor();
  const [sum] = await db`select coalesce(sum(m.qty),0)::int as n from sp_movements m join sp_products p on p.id = m.product_id where p.parent_id = ${tee.id}`;
  const shown = await page.locator(".stat").first().locator(".stat-value").innerText();
  must(Number(shown.replace(/,/g, "")) === sum.n, `on hand ${shown} should be the variants' total ${sum.n}`);
  must((await page.getByRole("heading", { name: "Correct the stock" }).count()) === 0, "no stock correction on a group");
  await page.getByRole("heading", { name: /Demand trend \(all variants\)/ }).waitFor();
});

await step("add colour variants to a product without stock: one per combination, existing ones skipped", async () => {
  await page.goto(`${base}/app/products`, { waitUntil: "networkidle" });
  await page.getByText("New product", { exact: true }).click();
  await page.getByLabel("Product name").fill("Enamel camp mug");
  await page.getByLabel("SKU").fill("MUG-ENAMEL");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.waitForURL(/\/app\/products\/[0-9a-f-]{36}$/);
  const opt = page.getByLabel("Options");
  await opt.fill("Colour: Green, Cream; Size: 350 ml");
  await page.getByRole("button", { name: "Add variants" }).click();
  await page.getByText("2 added").waitFor();
  const parent = await prod("MUG-ENAMEL");
  const kids = await db`select sku, options from sp_products where parent_id = ${parent.id} order by sku`;
  must(kids.map((k) => k.sku).join() === "MUG-ENAMEL-CREAM-350ML,MUG-ENAMEL-GREEN-350ML", `got ${kids.map((k) => k.sku)}`);
  await page.getByLabel("Add more options").fill("Colour: Green, Navy; Size: 350 ml");
  await page.getByRole("button", { name: "Add variants" }).click();
  await page.getByText("1 added").waitFor();
  must((await db`select count(*)::int as n from sp_products where parent_id = ${parent.id}`)[0].n === 3, "only Navy was new");
});

await step("variants are refused on a product that holds stock", async () => {
  const beans = await prod("BEAN-ETH-1K");
  await page.goto(`${base}/app/products/${beans.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Options").fill("Grind: Whole, Fine");
  await page.getByRole("button", { name: "Add variants" }).click();
  await page.getByRole("alert").filter({ hasText: "Variants keep their own stock" }).waitFor();
  must((await db`select count(*)::int as n from sp_products where parent_id = ${beans.id}`)[0].n === 0, "nothing created");
});

await step("a group cannot go on an order, and its variants can", async () => {
  await page.goto(`${base}/app/orders`, { waitUntil: "networkidle" });
  const [o] = await db`select id from sp_orders where workspace_id = ${ws.id} and kind = 'purchase' and status = 'draft' limit 1`;
  await page.goto(`${base}/app/orders/${o.id}`, { waitUntil: "networkidle" });
  const options = await page.locator("select[name=product] option").allInnerTexts();
  must(!options.some((t) => /^Barista T-shirt( \(|$)/.test(t.trim())), `group listed: ${options.filter((t) => /Barista/.test(t))}`);
  must(options.some((t) => t.includes("Barista T-shirt · M")), "variant M listed");
});

await step("barcode: a wrong check digit is refused, a good one is saved", async () => {
  const mug = await prod("MUG-STONE-WH");
  await page.goto(`${base}/app/products/${mug.id}`, { waitUntil: "networkidle" });
  const box = page.getByLabel("Barcode (optional)");
  await box.fill("4006381333932");
  await page.getByRole("button", { name: "Save product" }).click();
  await page.getByRole("alert").filter({ hasText: "last digit should be 1" }).waitFor();
  await page.getByLabel("Barcode (optional)").fill("4006 3813 3393 1");
  await page.getByRole("button", { name: "Save product" }).click();
  await poll(() => prod("MUG-STONE-WH"), (r) => r.barcode === "4006381333931", "barcode saved without spaces");
});

await step("barcode already on another product is refused, naming it", async () => {
  const black = await prod("MUG-STONE-BK");
  await page.goto(`${base}/app/products/${black.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Barcode (optional)").fill("4006381333931");
  await page.getByRole("button", { name: "Save product" }).click();
  await page.getByRole("alert").filter({ hasText: "already belongs to Stoneware mug, white" }).waitFor();
});

await step("scan box: a known barcode opens the product", async () => {
  const m = await prod("TEE-BARISTA-M");
  await page.goto(`${base}/app/products/scan`, { waitUntil: "networkidle" });
  await page.getByLabel("Barcode or SKU").fill(m.barcode);
  await page.getByLabel("Barcode or SKU").press("Enter"); // what a USB scanner does
  await page.waitForURL(new RegExp(`/app/products/${m.id}\\?scanned=1`));
  await page.getByText("Found by barcode").waitFor();
  await page.getByText("Variant of").waitFor();
});

await step("scan box: an unknown code offers to add it, with the barcode filled in", async () => {
  await page.goto(`${base}/app/products/scan?code=${encodeURIComponent("5000000000012")}`, { waitUntil: "networkidle" });
  await page.getByText("A valid EAN-13 barcode.").waitFor();
  must((await page.getByLabel("Barcode (optional)").inputValue()) === "5000000000012", "barcode prefilled");
  await page.goto(`${base}/app/products/scan?code=5000000000017`, { waitUntil: "networkidle" });
  await page.getByRole("alert").filter({ hasText: "last digit should be 2" }).waitFor();
});

await step("search finds a product by barcode", async () => {
  await page.goto(`${base}/app/products?q=4006381333931`, { waitUntil: "networkidle" });
  must((await page.locator("tbody tr").count()) === 1, "one row");
  await page.getByRole("link", { name: "Stoneware mug, white" }).waitFor();
});

await step("Demand screen: T-shirt rising/falling sizes add up, steady products read steady", async () => {
  await page.goto(`${base}/app/demand`, { waitUntil: "networkidle" });
  const row = (name) => page.locator("tbody tr").filter({ has: page.getByRole("link", { name, exact: true }) });
  await row("Ethiopia Yirgacheffe 1 kg").getByText("Steady").waitFor();
  must((await row("Barista T-shirt").count()) === 1, "T-shirt shown once, as a family");
  must((await page.getByRole("link", { name: /Barista T-shirt ·/ }).count()) === 0, "variants not listed separately");
  await page.goto(`${base}/app/demand?trend=steady`, { waitUntil: "networkidle" });
  must((await page.locator("tbody tr").count()) >= 10, "most products steady");
  const m = await prod("TEE-BARISTA-M");
  const s = await prod("TEE-BARISTA-S");
  await page.goto(`${base}/app/products/${m.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Demand trend").getByText(/^Rising/).waitFor();
  await page.goto(`${base}/app/products/${s.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Demand trend").getByText(/^Falling/).waitFor();
});

await step("no page errors", async () => must(errors.length === 0, errors.join(" | ")));

await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
