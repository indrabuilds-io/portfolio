// StockPilot end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9806";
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

const shot = (name, p = page) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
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
/** Reads "On hand" from a product page. */
async function onHand(name) {
  await page.goto(`${base}/app/products?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await page.waitForURL(/\/app\/products\/.+/);
  const v = await page.locator(".stat", { hasText: "On hand" }).locator(".stat-value").innerText();
  return Number(v.replace(/,/g, ""));
}

await step("landing page", async () => {
  await page.goto(base);
  await see("Never run out");
  await shot("landing.png");
});

await step("demo opens the overview", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Order planning");
  await see("Swiss Water Decaf 1 kg");
  await shot("overview.png");
});

await step("products: search, filters, sort", async () => {
  await page.goto(`${base}/app/products`);
  await see("Ethiopia Yirgacheffe 1 kg");
  await page.getByRole("link", { name: "Out of stock" }).click();
  await page.waitForURL(/status=out/);
  await see("Swiss Water Decaf 1 kg");
  if (await page.getByText("Ethiopia Yirgacheffe 1 kg").count()) throw new Error("in-stock item shown under Out of stock");
  await page.goto(`${base}/app/products?q=mug`);
  await see("Stoneware mug, white");
  await shot("products.png");
});

await step("product page shows ledger history that adds up", async () => {
  const n = await onHand("Kenya AA 250 g");
  const last = await page.locator("tbody tr").first().locator("td").last().innerText();
  if (Number(last.replace(/,/g, "")) !== n) throw new Error(`history balance ${last} ≠ on hand ${n}`);
  await shot("product.png");
});

await step("adjust stock: count correction, and refuses going below zero", async () => {
  const before = await onHand("Canvas tote bag");
  await page.getByLabel("Adjustment type").selectOption("set");
  await page.getByLabel(/^Quantity/).fill(String(before + 4));
  await page.getByLabel("Reason").fill("Monthly stock count");
  await page.getByRole("button", { name: "Update stock" }).click();
  await see("Stock updated");
  if ((await onHand("Canvas tote bag")) !== before + 4) throw new Error("count not applied");
  await page.getByLabel("Adjustment type").selectOption("change");
  await page.getByLabel(/^Quantity/).fill(String(-(before + 100)));
  await page.getByLabel("Reason").fill("Oops");
  await page.getByRole("button", { name: "Update stock" }).click();
  await see("Stock cannot go below zero.");
});

await step("reorder planning explains itself with the supplier's lead time", async () => {
  await onHand("Brazil Cerrado 1 kg");
  const planCard = page.getByRole("region", { name: "Reorder planning" });
  await planCard.getByText("The supplier takes 5 days to deliver.").waitFor();
  await planCard.getByText(/^Sells about [\d.]+ a day/).waitFor();
  await page.goto(`${base}/app`);
  await page.locator(".plan-table tr", { hasText: "Swiss Water Decaf 1 kg" }).getByText("Out of stock").first().waitFor();
});

await step("locations: stock per place, move stock, refuse moving more than is there", async () => {
  await page.getByRole("link", { name: "Locations" }).first().click();
  await page.waitForURL(/\/app\/locations/);
  await page.getByRole("link", { name: "Location Warehouse" }).getByText("75").waitFor(); // 30 + 30 + 15 moved in the demo
  await page.getByLabel("Product to move").selectOption({ label: "Kenya AA 250 g (BEAN-KEN-250)" });
  await page.getByLabel("From", { exact: true }).selectOption({ label: "Main store" });
  await page.getByLabel("To", { exact: true }).selectOption({ label: "Warehouse" });
  await page.getByLabel("Quantity").fill("5");
  await page.getByRole("button", { name: "Move stock" }).click();
  await see("Moved (TR-102)");
  await page.getByLabel("Product to move").selectOption({ label: "Kenya AA 250 g (BEAN-KEN-250)" });
  await page.getByLabel("From", { exact: true }).selectOption({ label: "Warehouse" });
  await page.getByLabel("To", { exact: true }).selectOption({ label: "Main store" });
  await page.getByLabel("Quantity").fill("999");
  await page.getByRole("button", { name: "Move stock" }).click();
  await see("Only 35 Kenya AA 250 g at that location.");
  await shot("locations.png");
  const total = await onHand("Kenya AA 250 g");
  const byLoc = page.getByRole("region", { name: "Stock by location" });
  await byLoc.locator(".row", { hasText: "Warehouse" }).getByText("35").waitFor();
  const main = Number((await byLoc.locator(".row", { hasText: "Main store" }).locator("strong").innerText()).replace(/,/g, ""));
  if (main + 35 !== total) throw new Error(`locations ${main} + 35 ≠ total ${total}`);
  await page.goto(`${base}/app/products?loc=${encodeURIComponent((await page.goto(`${base}/app/locations`), await page.getByRole("link", { name: "Location Warehouse" }).getAttribute("href")).split("loc=")[1])}`);
  await see("stock at Warehouse");
});

await step("returns: good items go back on the shelf, damaged ones are only recorded", async () => {
  const before = await onHand("Hand grinder, steel burr");
  const ret = page.getByRole("region", { name: "Returns" });
  await ret.getByLabel("Why it came back").fill("Wrong colour");
  await ret.getByRole("button", { name: "Record return" }).click();
  await ret.getByText("Return recorded, back in stock").waitFor();
  if ((await onHand("Hand grinder, steel burr")) !== before + 1) throw new Error("good return not restocked");
  await page.getByRole("region", { name: "Returns" }).getByLabel("Condition").selectOption("damaged");
  await page.getByRole("region", { name: "Returns" }).getByLabel("Why it came back").fill("Cracked burr");
  await page.getByRole("region", { name: "Returns" }).getByRole("button", { name: "Record return" }).click();
  await page.getByRole("region", { name: "Returns" }).getByText("Return recorded (not restocked)").waitFor();
  if ((await onHand("Hand grinder, steel burr")) !== before + 1) throw new Error("damaged return changed stock");
  await page.getByRole("region", { name: "Returns" }).getByText("Cracked burr · damaged, not restocked", { exact: false }).waitFor();
});

await step("sales order cannot ship without stock", async () => {
  await page.goto(`${base}/app/orders?kind=sales`);
  await page.getByRole("link", { name: "SO-5002" }).click();
  await page.getByRole("button", { name: "Ship and take from stock" }).click();
  await see("Not enough stock.");
  await see("Swiss Water Decaf 1 kg: need 2, have 0");
});

await step("receive a purchase order: stock goes up", async () => {
  const before = await onHand("Swiss Water Decaf 1 kg");
  await page.goto(`${base}/app/orders?kind=purchase`);
  await page.getByRole("link", { name: "PO-1001" }).click();
  await page.getByRole("button", { name: "Receive into stock" }).click();
  await see("This order is finished.");
  if ((await onHand("Swiss Water Decaf 1 kg")) !== before + 20) throw new Error("decaf not received");
});

await step("now the sales order ships: stock goes down", async () => {
  const before = await onHand("Colombia Huila 1 kg");
  await page.goto(`${base}/app/orders?kind=sales`);
  await page.getByRole("link", { name: "SO-5002" }).click();
  await page.getByRole("button", { name: "Ship and take from stock" }).click();
  await see("This order is finished.");
  if ((await onHand("Colombia Huila 1 kg")) !== before - 8) throw new Error("ship did not reduce stock");
});

await step("batches: received lot appears, shipping takes the earliest expiry", async () => {
  await onHand("Swiss Water Decaf 1 kg");
  const b = page.getByRole("region", { name: "Batches" });
  await b.locator(".row", { hasText: "DEC-2611" }).getByText("18", { exact: true }).first().waitFor(); // exact: a date like "18 Dec" must not match; 20 received with lot DEC-2611, 2 shipped on SO-5002
  await onHand("Kenya AA 250 g");
  await page.getByRole("region", { name: "Batches" }).locator(".row", { hasText: "KEN-2610" }).getByText(/Expires soon/).first().waitFor(); // the lot is split across store and warehouse
  await shot("batches.png");
});

await step("overview: expiring lots and unusual changes are flagged", async () => {
  await page.goto(`${base}/app`);
  const a = page.getByRole("region", { name: "Alerts" });
  await a.locator(".alert-row", { hasText: "DSC-2603" }).getByText("Expired").waitFor();
  await a.locator(".alert-row", { hasText: "KEN-2610" }).getByText("Expires soon").waitFor();
  await a.locator(".alert-row", { hasText: "Stoneware mug, white" }).getByText(/9 removed in one adjustment/).waitFor();
});

await step("stock count: find the difference, see what moved, apply it", async () => {
  const before = await onHand("Canvas tote bag");
  await page.goto(`${base}/app/counts`);
  await page.getByLabel("Location to count").selectOption({ label: "Main store" });
  await page.getByRole("button", { name: "Start a count" }).click();
  await page.waitForURL(/\/app\/counts\/[0-9a-f-]{36}$/);
  await page.getByLabel("Counted Canvas tote bag").fill(String(before - 2));
  await page.getByRole("button", { name: "Save counts" }).click();
  const diffs = page.getByRole("region", { name: "Differences" });
  await diffs.locator("summary", { hasText: "Canvas tote bag" }).getByText("-2").waitFor();
  await diffs.getByText(/1 counted · 0 match · 2 missing/).waitFor();
  await shot("count.png");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Apply differences" }).click();
  await see("Applied: 1 product corrected");
  if ((await onHand("Canvas tote bag")) !== before - 2) throw new Error("count not applied");
  await see("Stock count #1");
});

await step("suppliers: real delivery times and on-time share", async () => {
  await page.goto(`${base}/app/suppliers`);
  const brew = page.locator("tr", { hasText: "BrewTech Supply" });
  await brew.locator(".badge", { hasText: "33%" }).waitFor();
  await brew.getByText("Plan with 15 days, not 12.", { exact: false }).waitFor();
  await page.locator("tr", { hasText: "Highland Roasters" }).locator(".badge", { hasText: "100%" }).waitFor();
  await shot("suppliers.png");
});

await step("new sales order: add lines, confirm, ship", async () => {
  await page.goto(`${base}/app/orders?kind=sales`);
  await page.getByText("New sales order").click();
  await page.getByLabel("Customer").fill("Harbour Café");
  await page.getByRole("button", { name: "Create sales order" }).click();
  await page.waitForURL(/\/app\/orders\/.+/);
  await page.getByLabel("Product").selectOption(await page.locator("option", { hasText: "Gooseneck kettle 1 L" }).getAttribute("value"));
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await see("$118");
  await page.getByRole("button", { name: "Confirm order" }).click();
  await page.getByRole("button", { name: "Ship and take from stock" }).click();
  await see("This order is finished.");
  await shot("order.png");
});

await step("low stock: draft reorders in one click", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("button", { name: "Draft reorders" }).click();
  await page.waitForURL(/\/app\/orders/);
  await see("Draft");
});

await step("new product with opening stock", async () => {
  await page.goto(`${base}/app/products`);
  await page.getByText("New product").click();
  await page.getByLabel("Product name").fill("Cold brew bottle 1 L");
  await page.getByLabel("SKU").fill("btl cold 1l");
  await page.getByLabel("Category", { exact: true }).fill("Equipment");
  await page.getByLabel("Cost (USD)").fill("6.5");
  await page.getByLabel("Sale price (USD)").fill("18");
  await page.getByLabel("Opening stock").fill("24");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.waitForURL(/\/app\/products\/.+/);
  await see("BTL-COLD-1L");
  await page.goto(`${base}/app/products`);
  await page.getByText("New product").click();
  await page.getByLabel("Product name").fill("Duplicate");
  await page.getByLabel("SKU").fill("BTL-COLD-1L");
  await page.getByRole("button", { name: "Add product" }).click();
  await see("is already used by another product");
});

await step("CSV export", async () => {
  const res = await page.request.get(`${base}/api/export`);
  const text = await res.text();
  if (!res.ok() || !text.includes("SKU") || !text.includes("BTL-COLD-1L")) throw new Error("export missing data");
  const anon = await (await browser.newContext()).request.get(`${base}/api/export`);
  if (anon.status() !== 401) throw new Error(`export without sign-in returned ${anon.status()}`);
});

await step("suppliers", async () => {
  await page.goto(`${base}/app/suppliers`);
  await page.getByLabel("Supplier name").fill("Glass & Co");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await see("Glass & Co");
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await see("Order planning");
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
