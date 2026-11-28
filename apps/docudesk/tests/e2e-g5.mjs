// DocuDesk G5: categories, facts → custom fields, trash retention, per-folder permissions (owner vs member).
// Usage: node tests/e2e-g5.mjs [baseUrl]   (the dev server must be running via scripts/dev.mjs; it reads the dev database)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:9801";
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
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), "docudesk-g5-fail.png"), fullPage: true }).catch(() => {}); }
};

await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Try the live demo/ }).first().click();
await page.waitForURL(/\/app/);
const [ws] = await db`select id from core_workspaces where app = 'docudesk' and is_demo order by created_at desc limit 1`;

await step("categories: every document gets one; chips filter the list", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  const [{ n }] = await db`select count(*)::int n from dd_documents where workspace_id = ${ws.id} and category is null`;
  if (n) throw new Error(`${n} documents without a category`);
  const chips = page.getByRole("navigation", { name: "Filter by category" });
  const first = chips.getByRole("link").nth(1); // after "All categories"
  const label = (await first.innerText()).trim();
  const [name, count] = [label.replace(/\s*\d+$/, ""), Number(label.match(/(\d+)$/)[1])];
  await first.click();
  await page.waitForURL(new RegExp(`category=${name}`));
  const rows = await page.locator("main table tbody tr").count();
  if (rows !== count) throw new Error(`chip says ${count}, list shows ${rows}`);
  if ((await chips.getByRole("link", { name: new RegExp(`^${name}`) }).getAttribute("aria-current")) !== "true") throw new Error("chip not marked");
});

await step("insights: a detected fact is saved into the document's custom fields", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  await page.locator('main a[href^="/app/doc/"]').first().click();
  await page.waitForURL(/\/app\/doc\//);
  const id = page.url().split("/app/doc/")[1].split("?")[0];
  const panel = page.getByRole("region", { name: "Document insights" });
  await panel.getByRole("button", { name: /Summarize & extract facts|Refresh/ }).click();
  const btn = panel.getByRole("button", { name: /^Save .* as a custom field$/ }).first();
  await btn.waitFor({ timeout: 30000 });
  const [before] = await db`select meta from dd_documents where id = ${id}`;
  await btn.click();
  const msg = await panel.getByText(/^Saved “.*” as a custom field\.$/).innerText();
  const key = msg.match(/^Saved “(.*)” as a custom field\.$/)[1];
  const [d] = await db`select meta from dd_documents where id = ${id}`;
  if (!(key in d.meta) || key in before.meta) throw new Error(`meta: ${JSON.stringify(d.meta)}`);
  if (/:|\s{2}/.test(key) || key.length > 40) throw new Error(`badly formed key “${key}”`);
  await page.reload({ waitUntil: "networkidle" });
  await panel.getByRole("button", { name: /Summarize & extract facts|Refresh/ }).click();
  await panel.getByText("In custom fields").first().waitFor({ timeout: 30000 });
});

await step("trash retention: owner sets 90 days; texts and purge follow it", async () => {
  await page.goto(`${base}/app?view=trash`, { waitUntil: "networkidle" });
  const form = page.getByRole("form", { name: "Trash retention" });
  await form.getByLabel("Keep deleted documents for").selectOption("90");
  await form.getByRole("button", { name: "Save" }).click();
  await page.getByText("deleted forever after 90 days").waitFor();
  const [r] = await db`select trash_days from dd_settings where workspace_id = ${ws.id}`;
  if (r?.trash_days !== 90) throw new Error(`stored ${r?.trash_days}`);
  if ((await form.getByLabel("Keep deleted documents for").inputValue()) !== "90") throw new Error("select snapped back");
});

let secretTitle = "";
await step("folder permissions: owner makes a folder owners-and-admins only", async () => {
  await page.goto(`${base}/app`, { waitUntil: "networkidle" });
  const folder = page.locator("nav.folders a.folder-link[href*='folder=']").first();
  await folder.click();
  await page.waitForURL(/folder=/);
  const fid = new URL(page.url()).searchParams.get("folder");
  const [doc] = await db`select title from dd_documents where folder_id = ${fid} and trashed_at is null limit 1`;
  if (!doc) throw new Error("first folder is empty");
  secretTitle = doc.title;
  await page.getByRole("form", { name: "Folder access" }).getByRole("button", { name: "Make it owners and admins only" }).click();
  await page.getByText("owners and admins only", { exact: true }).waitFor();
  await page.locator("nav.folders").getByLabel("(owners and admins only)").waitFor();
  await page.getByRole("link", { name: secretTitle }).first().waitFor(); // the owner still sees it
});

await step("folder permissions: a member cannot list, search, open, ask about or export it", async () => {
  const mctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const m = await mctx.newPage();
  m.on("pageerror", (e) => errors.push(String(e)));
  const email = `g5-member-${Date.now()}@example.com`;
  await m.goto(`${base}/signup`, { waitUntil: "networkidle" });
  await m.getByLabel("Your name").fill("Mo Member");
  await m.getByLabel("Email").fill(email);
  await m.getByLabel("Password").fill("correct-horse-42");
  await m.getByRole("button", { name: "Create account" }).click();
  await m.waitForURL(/\/app/);
  const [u] = await db`select id from core_users where email = ${email} and app = 'docudesk'`;
  await db`insert into core_members (workspace_id, user_id, role) values (${ws.id}, ${u.id}, 'member')`;
  await db`update core_sessions set workspace_id = ${ws.id} where user_id = ${u.id}`;
  const [secret] = await db`select d.id from dd_documents d join dd_folders f on f.id = d.folder_id where d.title = ${secretTitle} and d.workspace_id = ${ws.id} and f.restricted`;

  await m.goto(`${base}/app`, { waitUntil: "networkidle" });
  if (await m.getByRole("link", { name: secretTitle }).count()) throw new Error("listed to a member");
  if (await m.locator("nav.folders").getByLabel("(owners and admins only)").count()) throw new Error("restricted folder shown to a member");
  await m.goto(`${base}/app?q=${encodeURIComponent(secretTitle.split(/\s+/)[0])}`, { waitUntil: "networkidle" });
  if (await m.getByRole("link", { name: secretTitle }).count()) throw new Error("found by search");
  const open = await m.goto(`${base}/app/doc/${secret.id}`);
  if (open.status() !== 404) throw new Error(`document page returned ${open.status()}`);
  const file = await m.request.get(`${base}/api/files/${secret.id}`);
  if (file.status() !== 404) throw new Error(`file download returned ${file.status()}`);
  const csv = await (await m.request.get(`${base}/api/export`)).text();
  if (csv.includes(secretTitle)) throw new Error("in the CSV export");
  // Ask with a word that appears only in the restricted document: its passages must not be used.
  const [w] = await db`select word from (select distinct regexp_split_to_table(lower(c.body), '[^a-z]+') as word from dd_chunks c where c.document_id = ${secret.id}) x
    where length(word) >= 8 and not exists (select 1 from dd_chunks o join dd_documents od on od.id = o.document_id
      where o.workspace_id = ${ws.id} and o.document_id <> ${secret.id} and od.trashed_at is null and lower(o.body) like '%' || x.word || '%') limit 1`;
  if (!w) throw new Error("no word unique to the restricted document");
  await m.goto(`${base}/app/ask`, { waitUntil: "networkidle" });
  await m.locator("main form textarea, main form input[type=text], main form input:not([type])").first().fill(`What does it say about ${w.word}?`);
  await m.keyboard.press("Enter");
  await m.getByText(/I could not find anything|From your documents/).first().waitFor({ timeout: 30000 });
  if (await m.locator(".bubble-a").getByText(secretTitle).count()) throw new Error("Ask used the restricted document");
  // Control: the owner asking the same question does get that document as a source (so the check above means something).
  await page.goto(`${base}/app/ask`, { waitUntil: "networkidle" });
  await page.locator("main form textarea, main form input[type=text], main form input:not([type])").first().fill(`What does it say about ${w.word}?`);
  await page.keyboard.press("Enter");
  await page.locator(".bubble-a").getByText(secretTitle).first().waitFor({ timeout: 30000 });
  await mctx.close();
});

await step("no browser errors", async () => {
  if (errors.length) throw new Error(errors.slice(0, 3).join(" | "));
});
await browser.close();
await db.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
