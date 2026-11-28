// BugBoard end-to-end check: list + filters, reporting with screenshots, the full fix → verify flow,
// duplicates, the public report form and file privacy.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running, ideally freshly started: the public form is rate limited)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9809";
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
const imagesLoaded = (p = page) =>
  p.waitForFunction(() => [...document.images].length > 0 && [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
const history = () => page.getByRole("region", { name: "History" });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

let newRef = "";
let reportUrl = "";
let fileHref = "";

await step("landing page", async () => {
  await page.goto(base);
  await see("actually get fixed.");
  await shot("landing.png");
});

await step("demo opens the bug list, critical first", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Checkout button is cut off");
  const first = await page.locator(".b-row .b-title").first().textContent();
  const firstPrio = await page.locator(".b-row .prio").first().textContent();
  if (firstPrio?.trim() !== "Critical") throw new Error(`first row is ${firstPrio}: ${first}`);
  await imagesLoaded();
  await shot("list.png");
});

await step("views, filters and jump to a bug number", async () => {
  await page.getByRole("navigation", { name: "Views" }).getByRole("link", { name: /Waiting for a check/ }).click();
  await page.waitForURL(/view=verify/);
  await see("POST /v1/orders returns 500");
  if (await page.getByText("Pricing page headline").count()) throw new Error("new bug shown in the verify view");
  await page.goto(`${base}/app`);
  await page.getByLabel("Filter by priority").selectOption("high");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/priority=high/);
  await see("Login sends me back");
  if (await page.getByText("Checkout button is cut off").count()) throw new Error("critical bug shown under the High filter");
  await page.goto(`${base}/app`);
  await page.getByLabel("Search bugs").fill("api-1");
  await page.getByLabel("Search bugs").press("Enter");
  await page.waitForURL(/q=api-1/);
  await see("1 bug matching");
  await see("Rate limit headers are missing"); // API-1 is the oldest API bug
});

await step("bug page shows the report, screenshot and history", async () => {
  const lower = await page.goto(`${base}/app/b/web-1`);
  if (lower.status() !== 200) throw new Error(`lower-case bug link returned ${lower.status()}`);
  await page.goto(`${base}/app?view=all`);
  await page.getByRole("link", { name: /Checkout button is cut off/ }).click();
  await see("Steps to reproduce");
  await see("Safari 18 · iOS 18.1");
  await see("checkout-button-cut-off.png");
  await see("Moving the footer above it");
  await imagesLoaded();
  fileHref = await page.locator(".gallery a").first().getAttribute("href");
  await shot("bug.png");
});

await step("report a new bug with a screenshot", async () => {
  await page.goto(`${base}/app/new`);
  await page.getByLabel("Project").selectOption({ label: "Web shop (WEB)" });
  await page.getByLabel("Priority").selectOption("high");
  await page.getByLabel("Title").fill("Coupon field accepts expired codes");
  await page.getByLabel("What went wrong?").fill("Expired coupon SUMMER24 still gives 20% off.");
  await page.getByLabel("Steps to reproduce").fill("1. Add an item\n2. Enter SUMMER24\n3. See the discount");
  await page.getByLabel("Severity").selectOption("blocker");
  await page.getByLabel("Found in release").selectOption({ label: "2.4.0" });
  await page.getByLabel("Labels", { exact: true }).fill("checkout, Coupons");
  await page.getByLabel("Add screenshots").setInputFiles({ name: "coupon.png", mimeType: "image/png", buffer: PNG });
  await see("coupon.png");
  await page.getByRole("button", { name: "Report bug" }).click();
  await page.waitForURL(/\/app\/b\/WEB-\d+$/, { timeout: 20000 });
  newRef = page.url().split("/").pop();
  await see("Coupon field accepts expired codes");
  await page.locator(".bug-head .sev", { hasText: "Blocker" }).waitFor();
  await page.locator(".bug-head .lbl", { hasText: "coupons" }).waitFor();
  await see("WEB 2.4.0");
  await see("coupon.png");
  await imagesLoaded();
});

await step("fake image is refused", async () => {
  await page.getByLabel("Add screenshots or logs").setInputFiles({ name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await page.getByRole("button", { name: "Attach" }).click();
  await see("Please attach a screenshot (PNG, JPG, GIF, WebP), a PDF or a text log.");
});

await step("flow: start → fixed → reopen needs a reason → verify & close", async () => {
  await page.reload();
  await page.getByRole("button", { name: "Start work" }).click();
  await history().getByText("started work").waitFor();
  if ((await page.getByLabel("Change assignee").locator("option:checked").textContent()) !== "Alex Morgan") throw new Error("start did not assign me");
  await page.getByRole("button", { name: "Mark as fixed" }).click();
  await history().getByText("marked it as fixed").waitFor();
  await page.getByRole("button", { name: "Reopen" }).click();
  await see("Please say why you are reopening it.");
  await page.getByLabel("Comment for this step").fill("Still works with SUMMER24 on the mobile checkout.");
  await page.getByRole("button", { name: "Reopen" }).click();
  await history().getByText("reopened it: the fix did not work").waitFor();
  await history().getByText("Still works with SUMMER24").waitFor();
  await page.getByRole("button", { name: "Mark as fixed" }).click();
  await page.getByRole("button", { name: "Verify & close" }).waitFor();
  await page.getByRole("button", { name: "Verify & close" }).click();
  await history().getByText("checked the fix and closed it").waitFor();
  await page.getByRole("button", { name: "Reopen" }).waitFor();
  await shot("closed.png");
});

await step("close as duplicate checks the other bug exists", async () => {
  await page.goto(`${base}/app?q=pricing`);
  await page.getByRole("link", { name: /Pricing page headline/ }).click();
  await page.waitForURL(/\/app\/b\//);
  await page.getByLabel("Close reason").selectOption("duplicate");
  await page.getByLabel("Duplicate of").fill("WEB-999");
  await page.getByRole("button", { name: "Close bug" }).click();
  await see("There is no bug WEB-999.");
  await page.getByLabel("Duplicate of").fill(newRef);
  await page.getByRole("button", { name: "Close bug" }).click();
  await history().getByText(`closed it as a duplicate of ${newRef}`).waitFor();
  await page.getByRole("link", { name: `Duplicate of ${newRef}` }).waitFor();
});

await step("change assignee and priority; comment", async () => {
  await page.goto(`${base}/app?q=rate limit`);
  await page.getByRole("link", { name: /Rate limit headers/ }).click();
  await page.waitForURL(/\/app\/b\//);
  await page.getByLabel("Change assignee").selectOption({ label: "Mei Chen" });
  await page.getByLabel("Change priority").selectOption("high");
  await page.getByRole("button", { name: "Save changes" }).click();
  await history().getByText("assigned it to Mei Chen").waitFor();
  await history().getByText("changed priority from Low to High").waitFor();
  await page.getByLabel("New comment").fill("Mei, can you add Retry-After to the 429 handler?");
  await page.getByRole("button", { name: "Post comment" }).click();
  await history().getByText("can you add Retry-After").waitFor();
});

await step("severity and labels: change them, then filter the list by a label", async () => {
  // Still on API-1 (rate limit headers).
  await page.getByLabel("Change severity").selectOption("major");
  await page.getByLabel("Change labels").fill("headers, SDK");
  await page.getByRole("button", { name: "Save changes" }).click();
  await history().getByText("changed severity from Minor to Major").waitFor();
  await history().getByText("set labels: headers, sdk").waitFor();
  await page.locator(".bug-head a.lbl", { hasText: "sdk" }).click();
  await page.waitForURL(/label=sdk/);
  await see("with the label");
  const rows = page.locator("a.b-row");
  if ((await rows.count()) !== 1 || !(await rows.first().innerText()).includes("Rate limit headers")) throw new Error("label filter wrong");
  await shot("labels.png");
});

await step("releases: a fix goes into the upcoming release, and the release notes list it", async () => {
  await page.goto(`${base}/app/b/API-1`);
  await page.getByRole("button", { name: "Start work" }).click();
  await history().getByText("started work").waitFor();
  await page.getByRole("button", { name: "Mark as fixed" }).click();
  await history().getByText("set Fixed in to API 1.9.0").waitFor();
  await page.locator(".facts").getByText("API 1.9.0").waitFor();
  await page.goto(`${base}/app/releases`);
  await page.getByRole("link", { name: "API 1.9.0" }).click();
  const fixed = page.getByRole("region", { name: "Fixed in this release" });
  await fixed.getByText("API-1").waitFor();
  await fixed.getByText("API-3").waitFor();
  await shot("release.png");
});

await step("releases: add one; the same version twice is refused", async () => {
  await page.goto(`${base}/app/releases`);
  const form = page.getByRole("form", { name: "New release" });
  await form.getByLabel("Release project").selectOption({ label: "Web shop (WEB)" });
  await form.getByLabel("Version").fill("2.6.0");
  await form.getByRole("button", { name: "Add release" }).click();
  await see("WEB 2.6.0 added");
  await page.getByRole("form", { name: "New release" }).getByLabel("Release project").selectOption({ label: "Web shop (WEB)" });
  await page.getByRole("form", { name: "New release" }).getByLabel("Version").fill("2.6.0");
  await page.getByRole("form", { name: "New release" }).getByRole("button", { name: "Add release" }).click();
  await see("WEB 2.6.0 already exists.");
});

await step("regression: reopening a verified fix that shipped flags it", async () => {
  await page.goto(`${base}/app/b/WEB-1`);
  await see("Search shows results from deleted products");
  await page.getByLabel("Comment for this step").fill("Deleted products are back in search since this week's deploy.");
  await page.getByRole("button", { name: "Reopen" }).click();
  await history().getByText("flagged it as a regression: it was fixed in WEB 2.4.0").waitFor();
  await page.locator(".bug-head .badge", { hasText: "Regression" }).waitFor();
  await page.goto(`${base}/app?view=all&regression=1`);
  const text = await page.locator(".card").last().innerText();
  if (!text.includes("Search shows results from deleted products") || !text.includes("Login sends me back")) throw new Error("regression filter wrong");
  if ((await page.locator("a.b-row").count()) !== 2) throw new Error("regression filter shows extra bugs");
});

await step("projects: new project, key must be unique", async () => {
  await page.goto(`${base}/app/projects`);
  await page.getByLabel("Project name").fill("Admin panel");
  await page.getByLabel("Short key (for bug numbers)").fill("web");
  await page.getByRole("button", { name: "Create project" }).click();
  await see("The key WEB is already used by another project.");
  await page.getByLabel("Short key (for bug numbers)").fill("ADM");
  await page.getByRole("button", { name: "Create project" }).click();
  await see("Project ADM created");
  await page.getByRole("article", { name: "Admin panel" }).waitFor();
  reportUrl = await page.getByLabel("Report link for Web shop", { exact: true }).inputValue();
});

let visitor;
await step("public report form: customer reports a bug with a screenshot", async () => {
  visitor = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  visitor.on("pageerror", (e) => errors.push(String(e)));
  current = visitor;
  await visitor.goto(reportUrl);
  await see("Found a bug?", visitor);
  await see("We will include your browser details", visitor);
  await visitor.getByRole("button", { name: "Send report" }).click(); // browser checks required fields
  await visitor.getByLabel("Your name").fill("Jamie Fox");
  await visitor.getByLabel("Email (optional)").fill("jamie@example.com");
  await visitor.getByLabel("Short summary").fill("Wishlist heart does nothing");
  await visitor.getByLabel("What happened?").fill("Tapping the heart on a product does not save it.");
  await visitor.getByLabel("Add screenshot (optional)").setInputFiles({ name: "wishlist.png", mimeType: "image/png", buffer: PNG });
  await shot("report-form.png", visitor);
  await visitor.getByRole("button", { name: "Send report" }).click();
  await see("Report sent", visitor);
  await see(/Your report WEB-\d+ was received/, visitor);
  const bad = await visitor.request.get(`${base}/report/${"x".repeat(24)}`);
  if (bad.status() !== 404) throw new Error(`bad report link returned ${bad.status()}`);
  current = page;
  await page.goto(`${base}/app?q=wishlist`);
  await page.getByRole("link", { name: /Wishlist heart does nothing/ }).click();
  await see("jamie@example.com");
  await see("reported it with the public form");
  await see("wishlist.png");
});

await step("files are private to the workspace", async () => {
  const own = await page.request.get(new URL(fileHref, base).toString());
  if (own.status() !== 200 || !own.headers()["content-type"].startsWith("image/png")) throw new Error(`own file ${own.status()}`);
  if (!(own.headers()["content-security-policy"] ?? "").includes("sandbox")) throw new Error("file served without sandbox");
  const anon = await (await browser.newContext()).request.get(new URL(fileHref, base).toString());
  if (anon.status() !== 401) throw new Error(`anonymous got ${anon.status()}`);
  const other = await (await browser.newContext()).newPage();
  await other.goto(base);
  await other.getByRole("button", { name: /Try the live demo/ }).first().click();
  await other.waitForURL(/\/app$/, { timeout: 30000 });
  const cross = await other.request.get(new URL(fileHref, base).toString());
  if (cross.status() !== 404) throw new Error(`another workspace got ${cross.status()}`);
  const otherBug = await other.goto(`${base}/app/b/${newRef}`);
  if (otherBug.status() !== 404) throw new Error(`another workspace opened ${newRef}: ${otherBug.status()}`);
  await other.context().close();
});

await step("AI triage (built-in mode): suggests priority and finds the duplicate", async () => {
  await page.goto(`${base}/app/new`);
  await page.getByLabel("Title").fill("Large profile photos never finish uploading");
  await page.getByLabel("What went wrong?").fill("Uploading a large profile photo fails and the spinner never stops.");
  await page.getByRole("button", { name: "Report bug" }).click();
  await page.waitForURL(/\/app\/b\/WEB-\d+$/, { timeout: 20000 });
  const panel = page.getByRole("region", { name: "AI triage" });
  await panel.getByRole("button", { name: "Suggest priority & find duplicates" }).click();
  await panel.getByText("Built-in", { exact: true }).waitFor();
  await panel.getByText("Possible duplicates:").waitFor();
  await panel.getByRole("link", { name: /Profile picture upload fails for large photos/ }).waitFor();
  await panel.getByText("no AI key set").waitFor();
  await shot("triage.png");
  await panel.getByRole("button", { name: "Use High" }).click();
  await panel.getByText("Priority updated").waitFor();
  await history().getByText("changed priority from Medium to High").waitFor();
});

await step("mark up a screenshot with a box and an arrow before uploading", async () => {
  await page.goto(`${base}/app/new`);
  // A plain grey 400×240 "screenshot", made in the browser.
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400; c.height = 240;
    const x = c.getContext("2d");
    x.fillStyle = "#d0d4dc"; x.fillRect(0, 0, 400, 240);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Title").fill("Banner covers the menu on tablets");
  await page.getByLabel("What went wrong?").fill("The promo banner sits on top of the main menu at 800 px wide.");
  await page.getByLabel("Add screenshots").setInputFiles({ name: "tablet.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await page.getByRole("button", { name: "Mark up tablet.png" }).click();
  const dlg = page.getByRole("dialog", { name: "Annotate screenshot" });
  const canvas = dlg.locator("canvas");
  await canvas.waitFor();
  const box = await canvas.boundingBox();
  const drag = async (x1, y1, x2, y2) => {
    await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 6 });
    await page.mouse.up();
  };
  await drag(0.2, 0.2, 0.6, 0.6);
  await dlg.getByRole("button", { name: "↗ Arrow" }).click();
  await drag(0.9, 0.9, 0.65, 0.65);
  await dlg.getByLabel("Drawing area: 2 marks").waitFor();
  await dlg.getByRole("button", { name: "Undo" }).click();
  await dlg.getByLabel("Drawing area: 1 mark").waitFor();
  await drag(0.9, 0.9, 0.65, 0.65);
  await shot("annotate.png");
  await dlg.getByRole("button", { name: "Use marked-up picture" }).click();
  await dlg.waitFor({ state: "detached" });
  await see("tablet-annotated.png");
  await page.getByRole("button", { name: "Report bug" }).click();
  await page.waitForURL(/\/app\/b\/WEB-\d+$/, { timeout: 20000 });
  await see("tablet-annotated.png");
  await imagesLoaded();
  // The stored picture really contains the red marks (the original was plain grey).
  const red = await page.evaluate(async () => {
    const img = [...document.images].find((i) => i.alt === "tablet-annotated.png");
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90) n++;
    return { n, w: c.width, h: c.height };
  });
  if (red.w !== 400 || red.h !== 240) throw new Error(`annotated image size ${red.w}×${red.h}`);
  if (red.n < 500) throw new Error(`only ${red.n} red pixels in the annotated screenshot`);
});

await step("report check: summary, missing details, ask the reporter", async () => {
  await page.goto(`${base}/app/b/MOB-2`);
  const full = page.getByRole("region", { name: "Report check" });
  await full.getByText("5 of 5 needed details").waitFor();
  await full.getByText("Everything needed to reproduce it is here.").waitFor();
  await page.goto(`${base}/app/b/MOB-3`);
  const rc = page.getByRole("region", { name: "Report check" });
  await rc.getByLabel("Summary").getByText(/^Minor: Dark mode: settings text is unreadable\. Grey text/).waitFor();
  const gaps = rc.getByRole("list", { name: "Missing details" });
  await gaps.getByText("No steps to reproduce.").waitFor();
  await gaps.getByText("No expected result.").waitFor();
  await shot("report-check.png");
  await rc.getByRole("button", { name: "Ask in a comment" }).click();
  await rc.getByText("Questions added as a comment").waitFor();
  await history().getByText(/To help us reproduce this, could you tell us:\s+- What exactly did you click or type/).waitFor();
});

await step("overview shows counts, chart and team load", async () => {
  await page.goto(`${base}/app/overview`);
  await see("Critical open");
  await see("Waiting for a check");
  await page.getByRole("region", { name: "Team load" }).getByText("Mei Chen").waitFor();
  await page.getByRole("img", { name: /Bugs reported and closed per day/ }).waitFor();
  await shot("overview.png");
});

await step("mobile layout", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  m.on("pageerror", (e) => errors.push(String(e)));
  await m.goto(base);
  await m.getByRole("button", { name: /Try the live demo/ }).first().click();
  await m.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Checkout button is cut off", m);
  const wide = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (wide) throw new Error("page scrolls sideways on mobile");
  await m.screenshot({ path: path.join(shots, "mobile.png") });
  await m.context().close();
});

await step("no browser errors", async () => {
  const real = errors.filter((e) => !/Failed to load resource: the server responded with a status of 40[14]/.test(e));
  if (real.length) throw new Error(real.slice(0, 3).join(" | "));
});

await browser.close();
