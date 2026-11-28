// ClientSpace end-to-end check: agency side + the client's private portal.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running, ideally freshly started: portal actions are rate limited)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9804";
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

let current = page;
const shot = (name, p = current) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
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
// A tiny valid PNG (1x1) and a fake "PNG" that is really HTML.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

let portalUrl = "";
let client;

await step("landing page", async () => {
  await page.goto(base);
  await see("Clients approve work");
  await shot("landing.png");
});

await step("demo opens the clients", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Brightlabs");
  await see("Verde Café");
  await shot("clients.png");
});

await step("client page: approvals, files, activity", async () => {
  await page.getByRole("link", { name: /Brightlabs/ }).click();
  await page.waitForURL(/\/app\/c\//);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Approvals/ }).click();
  await see("Homepage design");
  portalUrl = await page.getByLabel("Client portal link").inputValue();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Files/ }).click();
  await see("Brand guidelines.pdf");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Activity" }).click();
  await see("uploaded Scope of work.pdf");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Approvals/ }).click();
  await shot("client.png");
});

await step("progress hub: milestones, a request template, client tasks, summary", async () => {
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Progress/ }).click();
  await page.waitForURL(/tab=progress/);
  await page.getByRole("region", { name: "Activity summary" }).getByText(/^Last 14 days: .*Open now: 2 approvals waiting, 2 file requests open, 2 client tasks to do\./).waitFor();
  const ms = page.getByRole("region", { name: "Milestones" });
  await ms.getByText("2 of 5 done").waitFor();
  await ms.getByRole("checkbox", { name: "Homepage and pricing designs" }).click();
  await ms.getByText("3 of 5 done").waitFor();
  await ms.getByLabel("Milestone title").fill("Content freeze");
  await ms.getByRole("button", { name: "Add" }).click();
  await ms.getByText("3 of 6 done").waitFor();
  const req = page.getByRole("region", { name: "File requests" });
  await req.getByLabel("Request template").selectOption({ label: "Template: Website content (3 files)" });
  await req.getByRole("button", { name: "Ask for these files" }).click();
  await req.getByText("Page copy").waitFor();
  await req.getByText("Team bios").waitFor();
  const tasks = page.getByRole("region", { name: "Client tasks" });
  await tasks.getByLabel("Client task", { exact: true }).fill("Approve the sitemap");
  await tasks.getByRole("button", { name: "Add" }).click();
  await tasks.getByText("Approve the sitemap").waitFor();
  await shot("progress.png");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Approvals/ }).click();
  await page.waitForURL(/tab=approvals/);
});

await step("send a new item for approval with an upload", async () => {
  await page.getByLabel("What needs approval?").fill("Logo animation");
  await page.getByLabel("Note for the client").fill("Short 2-second intro for videos.");
  await page.getByLabel("…or upload a new file").setInputFiles({ name: "logo-frame.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.waitForURL(/\/a\//);
  await see("Waiting for client");
});

await step("fake image is refused", async () => {
  await page.goBack();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Files/ }).click();
  await page.waitForURL(/tab=files/);
  await page.waitForLoadState("networkidle");
  await page.locator("input[type=file]").setInputFiles({ name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await see("Please upload a PDF, image, Office file, ZIP, TXT or CSV.");
});

await step("client portal: approve one, request changes on another", async () => {
  client = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  client.on("pageerror", (e) => errors.push(String(e)));
  current = client;
  await client.goto(portalUrl);
  await see("Hi Hannah", client);
  await see("waiting for your approval", client);
  const img = client.getByRole("article", { name: "Homepage design" }).locator("img").first();
  await img.waitFor();
  await client.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle(), { timeout: 10000 });
  await client.getByRole("article", { name: "Homepage design" }).scrollIntoViewIfNeeded();
  await shot("portal.png", client);
  const logo = client.getByRole("article", { name: "Logo animation" });
  await logo.getByRole("button", { name: "Approve" }).click();
  await logo.waitFor({ state: "detached" });
  const pricing = client.getByRole("article", { name: "Pricing page" });
  await pricing.getByRole("button", { name: "Request changes" }).click();
  await see("Please tell us what to change.", client);
  await pricing.getByLabel(/Comment/).fill("Please add a monthly price under each yearly price.");
  await pricing.getByRole("button", { name: "Request changes" }).click();
  await pricing.waitFor({ state: "detached" });
  await see("History", client);
  current = page;
});

await step("portal progress hub: the client sends a requested file and ticks a task", async () => {
  current = client;
  const hub = client.getByRole("region", { name: "Project progress" });
  await hub.getByText("50%").waitFor(); // 3 of 6 milestones
  await hub.getByText("up next").waitFor();
  const need = client.getByRole("region", { name: "We need from you" });
  const logos = need.getByRole("group", { name: "Request Customer logos" });
  await logos.getByLabel("File for Customer logos").setInputFiles({ name: "logos.png", mimeType: "image/png", buffer: PNG });
  await logos.getByRole("button", { name: "Send" }).click();
  await logos.waitFor({ state: "detached" });
  await need.getByRole("checkbox", { name: "Book the design review call" }).click();
  await need.getByRole("checkbox", { name: "Book the design review call", checked: true }).waitFor();
  await shot("portal-hub.png", client);
  current = page;
  await page.goto(page.url().replace(/\?.*$/, "") + "?tab=progress");
  await page.getByRole("region", { name: "File requests" }).locator("li", { hasText: "Customer logos" }).getByText("Received").waitFor();
  await page.getByRole("region", { name: "Client tasks" }).getByText("Done by Hannah Lee").waitFor();
});

await step("client uploads a file; agency sees it", async () => {
  current = client;
  await client.locator(".dropzone input[type=file]").setInputFiles({ name: "our-logo.png", mimeType: "image/png", buffer: PNG });
  await see("1 file uploaded", client);
  current = page;
  await page.goto(page.url().replace(/\?.*$/, "") + "?tab=files");
  await see("our-logo.png");
  await see("Hannah Lee (client)");
});

await step("portal files are private to that client", async () => {
  const href = await client.locator("a.file-card").first().getAttribute("href");
  const ok = await client.request.get(new URL(href, base).toString());
  if (ok.status() !== 200) throw new Error(`own file ${ok.status()}`);
  const fileId = href.split("/files/")[1].split("?")[0];
  const bad = await client.request.get(`${base}/api/portal/${"x".repeat(24)}/files/${fileId}`);
  if (bad.status() !== 404) throw new Error(`wrong token returned ${bad.status()}`);
  const anon = await (await browser.newContext()).request.get(`${base}/api/files/${fileId}`);
  if (anon.status() !== 401) throw new Error(`agency route without sign-in returned ${anon.status()}`);
});

await step("agency sends version 2 after changes", async () => {
  await page.goto(`${base}/app/approvals`);
  await see("Your turn: changes requested");
  await page.getByRole("link", { name: /Pricing page/ }).click();
  await see("Please add a monthly price");
  await page.getByLabel("What changed?").fill("Monthly prices added under each plan.");
  await page.getByRole("button", { name: "Send new version" }).click();
  await see("Waiting for client");
  await see("version 2");
});

await step("new link stops the old one", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Brightlabs/ }).click();
  await page.getByRole("button", { name: /New link/ }).click();
  await page.waitForFunction((old) => document.querySelector("input[aria-label='Client portal link']")?.value !== old, portalUrl);
  const res = await client.goto(portalUrl);
  if (res.status() !== 404) throw new Error(`old link still works (${res.status()})`);
});

await step("approval reminder and link expiry", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Nordic Med/ }).click();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /Approvals/ }).click();
  const nudge = page.getByRole("region", { name: "Reminder" });
  const text = await nudge.getByLabel("Reminder message").inputValue();
  if (!text.startsWith("Hi Emma,") || !text.includes("- Patient app screens (needed by") || !text.includes("/portal/")) throw new Error(`reminder: ${text}`);
  const mail = await nudge.getByRole("link", { name: "Open in my email" }).getAttribute("href");
  if (!mail.startsWith("mailto:emma@nordicmed.se?")) throw new Error(`mailto: ${mail}`);
  await shot("reminder.png");
  await nudge.getByRole("button", { name: "I sent it" }).click();
  await nudge.waitFor({ state: "detached" });
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Activity" }).click();
  await see("sent a reminder about 1 approval");
  await page.getByLabel("Link expires after").selectOption("7");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Expires in 7 days").waitFor();
});

await step("create a new client", async () => {
  await page.goto(`${base}/app`);
  await page.getByText("New client").click();
  await page.getByLabel("Company").fill("Peak Fitness");
  await page.getByLabel("Contact person").fill("Noah Williams");
  await page.getByLabel("Contact email").fill("noah@peakfit.com");
  await page.getByRole("button", { name: "Create client space" }).click();
  await page.waitForURL(/\/app\/c\//);
  await see("Peak Fitness");
});

await step("signed-out visitor cannot open the agency side", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile portal", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  current = m;
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Nordic Med/ }).click();
  const link = await page.getByLabel("Client portal link").inputValue();
  await m.goto(link);
  await see("Hi Emma", m);
  await shot("mobile.png", m);
  current = page;
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
