// FormForge end-to-end check: builder, publishing, the public form with server-side checks,
// answers + CSV, analytics, two-tab save conflict, embed headers and privacy.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running, ideally freshly started: the public form is rate limited)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9810";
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
const watch = (p) => {
  p.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} [on ${p.url().replace(base, "")}]`));
  p.on("pageerror", (e) => errors.push(String(e)));
};
watch(page);

let current = page;
const shot = (name, p = current) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
const step = async (name, fn) => {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n ", e.message.split("\n").filter((l) => l.trim() && !/^Call log/.test(l)).slice(0, 3).join(" | "));
    await shot(`fail-${name.replace(/\W+/g, "-")}.png`).catch(() => {});
    process.exitCode = 1;
  }
};
const see = (t, p = page) => p.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
const tab = (name) => page.getByRole("navigation", { name: "Form sections" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();

let feedbackUrl = "";
let newFormUrl = "";
let publicUrl = "";

await step("landing page", async () => {
  await page.goto(base);
  await see("see answers as charts.");
  await shot("landing.png");
});

await step("demo opens the forms list", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await page.getByRole("link", { name: "Customer feedback" }).waitFor();
  await page.getByRole("link", { name: "Webinar sign-up" }).waitFor();
  await page.getByRole("link", { name: "Contact us" }).getByText("Draft").waitFor();
  await shot("forms.png");
});

await step("analytics: per-question charts and answers per day", async () => {
  await page.getByRole("link", { name: "Customer feedback" }).click();
  await page.waitForURL(/\/app\/f\//);
  feedbackUrl = page.url();
  await tab("Analytics");
  await page.waitForURL(/tab=analytics/);
  await page.getByRole("img", { name: /Answers per day/ }).waitFor();
  const rating = page.getByRole("region", { name: "Results: How happy are you with us overall?" });
  await rating.getByText("/ 5").waitFor();
  await page.getByRole("region", { name: "Results: What did you mostly use?" }).getByText("Online shop").waitFor();
  await page.getByRole("region", { name: "Results: Would you recommend us to a friend?" }).getByText("Yes", { exact: true }).waitFor();
  await shot("analytics.png");
});

await step("AI summary (built-in mode) groups written answers into themes", async () => {
  await page.getByRole("button", { name: "Summarize answers to What should we improve?" }).click();
  const sum = page.getByRole("status", { name: "Summary of What should we improve?" });
  await sum.getByText("Built-in", { exact: true }).waitFor();
  await sum.getByText(/written answers\. Most mentioned:/).waitFor();
  if ((await sum.locator(".theme").count()) < 2) throw new Error("fewer than 2 themes");
  await sum.getByText("no AI key set").waitFor();
  await sum.scrollIntoViewIfNeeded();
  await shot("summary.png");
});

await step("answers: table, search and safe CSV download", async () => {
  await tab("Answers");
  await page.waitForURL(/tab=answers/);
  await see("86 answers");
  await page.getByLabel("Search answers").fill("dark mode");
  await page.getByLabel("Search answers").press("Enter");
  await page.waitForURL(/q=dark/);
  await see("matching");
  const shown = await page.locator("table.answers tbody tr").count();
  if (shown < 1 || shown >= 86) throw new Error(`search showed ${shown} rows`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download CSV" }).click()]);
  const csv = await (await import("node:fs/promises")).readFile(await dl.path(), "utf8");
  if (!csv.startsWith("﻿\"#\",\"Submitted at (UTC)\",\"How happy are you")) throw new Error(`bad CSV head: ${csv.slice(0, 80)}`);
  if (csv.trim().split("\r\n").length !== 87) throw new Error(`CSV has ${csv.trim().split("\r\n").length} lines`);
  const anon = await (await browser.newContext()).request.get(`${base}/api/forms/${feedbackUrl.split("/f/")[1]}/csv`);
  if (anon.status() !== 401) throw new Error(`CSV without sign-in returned ${anon.status()}`);
});

await step("builder: new blank form, add questions, live preview, save", async () => {
  await page.goto(`${base}/app`);
  await page.locator("summary", { hasText: "New form" }).click();
  await page.getByRole("button", { name: /Blank form/ }).click();
  await page.waitForURL(/\/app\/f\/[0-9a-f-]+$/);
  newFormUrl = page.url();
  await page.getByLabel("Form title").fill("Bug bash sign-up");
  await page.getByLabel("Question 1 text").fill("Your full name");
  await page.getByRole("button", { name: "Add Single choice" }).click();
  await page.getByLabel("Question 2 text").fill("Which day suits you?");
  await page.getByLabel("Question 2 options").fill("Monday\nWednesday\nFriday");
  await page.getByLabel("Question 2 required").check({ force: true });
  await page.getByRole("button", { name: "Add Email" }).click();
  await page.getByLabel("Question 3 text").fill("Work email");
  await page.getByLabel("Question 3 required").check({ force: true });
  await page.getByRole("button", { name: "Add Rating" }).click();
  await page.getByLabel("Question 4 text").fill("How excited are you?");
  await page.getByRole("button", { name: "Add Number" }).click();
  await page.getByLabel("Question 5 text").fill("Years of experience");
  await page.getByLabel("Question 5 smallest number").fill("0");
  await page.getByLabel("Question 5 largest number").fill("50");
  await page.getByRole("button", { name: "Move question 5 up" }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Question 4 text"]')?.value === "Years of experience", null, { timeout: 5000 })
    .catch(() => { throw new Error("move up did not work"); });
  const preview = page.getByLabel("Live preview");
  await preview.getByText("Which day suits you?").waitFor();
  await preview.getByText("Wednesday").waitFor();
  await see("Unsaved changes");
  await shot("builder.png");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("All changes saved");
  await page.reload();
  // Poll: on a slow machine the builder may still be hydrating right after reload. The message shows what was there.
  const opts = page.getByLabel("Question 2 options");
  await page.waitForFunction((el) => el?.value === "Monday\nWednesday\nFriday", await opts.elementHandle(), { timeout: 10000 })
    .catch(async () => { throw new Error(`options not saved: ${JSON.stringify(await opts.inputValue())}`); });
  if ((await page.getByLabel("Form title").inputValue()) !== "Bug bash sign-up") throw new Error("title not saved");
});

await step("builder refuses a choice question with one option", async () => {
  await page.getByRole("button", { name: "Add Checkboxes" }).click();
  await page.getByLabel("Question 6 text").fill("Snacks");
  await page.getByLabel("Question 6 options").fill("Pizza");
  await page.keyboard.press("Control+s");
  await see("Question 6 (“Snacks”): add at least two options.");
  await page.getByRole("button", { name: "Delete question 6" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("All changes saved");
});

await step("two tabs: the older tab cannot overwrite newer changes", async () => {
  const other = await ctx.newPage();
  watch(other);
  await other.goto(newFormUrl);
  await other.getByLabel("Form title").fill("Bug bash sign-up (tab 2)");
  await other.getByRole("button", { name: "Save", exact: true }).click();
  await other.getByText("All changes saved").waitFor();
  await other.close();
  await page.getByLabel("Form title").fill("Bug bash sign-up (tab 1)");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("This form was changed somewhere else");
  await page.reload();
  if ((await page.getByLabel("Form title").inputValue()) !== "Bug bash sign-up (tab 2)") throw new Error("newer save was overwritten");
});

await step("draft link does not work until published", async () => {
  await tab("Share");
  await page.waitForURL(/tab=share/);
  publicUrl = await page.getByLabel("Public form link", { exact: true }).inputValue();
  const draft = await page.request.get(publicUrl);
  if (draft.status() !== 404) throw new Error(`draft form returned ${draft.status()}`);
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("button", { name: "Close form" }).waitFor();
  await see("The form is live");
  const embed = await page.getByLabel("Embed code", { exact: true }).inputValue();
  if (!embed.includes(`${publicUrl}?embed=1`)) throw new Error("embed code has the wrong link");
});

let visitor;
let eventUrl = "";
await step("public form: server checks answers, then thanks the person", async () => {
  visitor = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watch(visitor);
  current = visitor;
  await visitor.goto(publicUrl);
  await see("Bug bash sign-up (tab 2)", visitor);
  await visitor.getByRole("button", { name: "Send" }).click();
  await see("Please check the highlighted questions.", visitor);
  await see("This question is required.", visitor);
  await see("Please choose one.", visitor);
  await visitor.getByLabel("Your full name").fill("Rosa Diaz");
  await visitor.getByLabel("Work email").fill("rosa@not-an-email");
  await visitor.getByLabel("Years of experience").fill("80");
  await visitor.getByText("Wednesday").click();
  await visitor.getByRole("button", { name: "Send" }).click();
  await see("Please enter a valid email", visitor);
  await see("Please enter 50 or less.", visitor);
  if ((await visitor.getByLabel("Your full name").inputValue()) !== "Rosa Diaz") throw new Error("typed name was lost after an error");
  if (!(await visitor.getByRole("radio", { name: "Wednesday" }).isChecked())) throw new Error("choice was lost after an error");
  await visitor.getByLabel("Work email").fill("rosa@nine-nine.com");
  await visitor.getByLabel("Years of experience").fill("7");
  await visitor.getByLabel("4 stars").check({ force: true });
  await shot("public.png", visitor);
  await visitor.getByRole("button", { name: "Send" }).click();
  await see("Sent!", visitor);
  await see("Thanks! Your answers were sent.", visitor);
  const head = await visitor.request.get(publicUrl);
  if (head.headers()["x-frame-options"]) throw new Error("public form refuses to be embedded");
  if (!(head.headers()["content-security-policy"] ?? "").includes("frame-ancestors *")) throw new Error("public form misses frame-ancestors");
  const app = await visitor.request.get(`${base}/login`);
  if (app.headers()["x-frame-options"] !== "SAMEORIGIN") throw new Error("app pages can be framed");
  current = page;
});

await step("team sees the answer in the table and analytics", async () => {
  await page.goto(`${newFormUrl}?tab=answers`);
  await see("1 answer");
  await see("rosa@nine-nine.com");
  await page.locator("td", { hasText: "★★★★" }).first().waitFor();
  await tab("Analytics");
  await page.getByRole("region", { name: "Results: Which day suits you?" }).getByText("100%").waitFor();
  await page.getByRole("region", { name: "Results: Years of experience" }).getByText("Average").waitFor();
});

await step("closing the form stops new answers", async () => {
  await tab("Share");
  await page.getByRole("button", { name: "Close form" }).click();
  await page.getByRole("button", { name: "Open again" }).waitFor();
  current = visitor;
  await visitor.goto(publicUrl);
  await see("This form is closed", visitor);
  current = page;
});

await step("adaptive form: steps and questions follow the answers", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: "Product day sign-up" }).click();
  await page.waitForURL(/\/app\/f\//);
  eventUrl = page.url();
  await tab("Share");
  const link = await page.getByLabel("Public form link", { exact: true }).inputValue();
  const v = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watch(v);
  current = v;
  await v.goto(link);
  const progress = v.getByLabel("Progress");
  // Until "How will you join?" is answered the visit page does not apply, so there are 2 steps.
  await progress.getByText("Step 1 of 2 · About you").waitFor();
  if (await v.getByText("Last step").isVisible()) throw new Error("later steps are showing on step 1");
  await v.getByRole("button", { name: "Next" }).click();
  await see("This question is required.", v); // checked before moving on
  await progress.getByText("Step 1 of 2").waitFor();
  await v.getByLabel("Full name").fill("Lina Berg");
  await v.getByLabel("Email").fill("lina@example.com");
  await v.getByText("Online", { exact: true }).click();
  await progress.getByText("Step 1 of 2 · About you").waitFor(); // the visit page is not for online guests
  await v.getByRole("button", { name: "Next" }).click();
  await progress.getByText("Step 2 of 2 · Last step").waitFor();
  await v.getByText("Shall we send you the recording?").waitFor();
  if (await v.getByText("What keeps you from coming?").isVisible()) throw new Error("reason shown to an online guest");
  // Change of plan: coming in person after all.
  await v.getByRole("button", { name: "Back" }).click();
  await v.getByText("In person", { exact: true }).click();
  await progress.getByText("Step 1 of 3").waitFor();
  await v.getByRole("button", { name: "Next" }).click();
  await progress.getByText("Step 2 of 3 · Your visit").waitFor();
  if (await v.getByText("How many nights?").isVisible()) throw new Error("nights shown before choosing a hotel");
  await v.getByRole("radio", { name: "Yes" }).check({ force: true });
  await v.getByText("How many nights?").waitFor();
  await v.getByRole("button", { name: "Next" }).click();
  await see("This question is required.", v);
  await v.getByLabel("How many nights?").fill("3");
  await v.getByText("This question is required.").waitFor({ state: "hidden" }); // the message goes once it is answered
  await shot("steps.png", v);
  await v.getByRole("button", { name: "Next" }).click();
  await progress.getByText("Step 3 of 3 · Last step").waitFor();
  if (await v.getByText("Shall we send you the recording?").isVisible()) throw new Error("recording question shown to an in-person guest");
  // Back to step 1 and switch to Online: the hotel answers are now hidden and must not be saved.
  await v.getByRole("button", { name: "Back" }).click();
  await v.getByRole("button", { name: "Back" }).click();
  await v.getByText("Online", { exact: true }).click();
  await v.getByRole("button", { name: "Next" }).click();
  await v.getByRole("button", { name: "Send" }).click();
  await see("Sent!", v);
  current = page;
  await v.context().close();
  await page.goto(`${eventUrl}?tab=answers&q=lina`);
  const cell = async (label) => {
    const heads = await page.locator("table.answers thead th").evaluateAll((ths) => ths.map((t) => t.getAttribute("title") ?? ""));
    const i = heads.findIndex((h) => h === label);
    if (i < 0) throw new Error(`no column ${label}`);
    return (await page.locator("table.answers tbody tr").first().locator("td").nth(i).innerText()).trim();
  };
  if ((await cell("How will you join?")) !== "Online") throw new Error("attending not saved");
  for (const hidden of ["Do you need a hotel?", "How many nights?"]) {
    if ((await cell(hidden)) !== "—") throw new Error(`hidden answer saved for ${hidden}: ${await cell(hidden)}`);
  }
  const csv = await (await page.request.get(`${base}/api/forms/${eventUrl.split("/f/")[1]}/csv`)).text();
  if (csv.includes("About you") || csv.includes("Your visit")) throw new Error("page breaks appear as CSV columns");
});

await step("builder: add a rule and a page break", async () => {
  await page.goto(`${base}/app`);
  await page.locator("summary", { hasText: "New form" }).click();
  await page.getByRole("button", { name: /Blank form/ }).click();
  await page.waitForURL(/\/app\/f\/[0-9a-f-]+$/);
  await page.getByLabel("Form title").fill("Hardware check");
  await page.getByRole("button", { name: "Add Yes / No" }).click();
  await page.getByLabel("Question 2 text").fill("Do you have a laptop?");
  await page.getByRole("button", { name: "Add Short text" }).click();
  await page.getByLabel("Question 3 text").fill("Which laptop?");
  await page.getByLabel("Question 3 show only if").check({ force: true });
  await page.getByLabel("Question 3 rule question").selectOption({ label: "Do you have a laptop?" });
  await page.getByLabel("Question 3 rule value").selectOption("Yes");
  await page.getByLabel("Live preview").getByText("Shown if “Do you have a laptop?” is Yes").waitFor();
  await page.getByRole("button", { name: "Add New page" }).click();
  await page.getByLabel("Page 4 title").fill("Extras");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("Page “Extras” has no questions.");
  await page.getByRole("button", { name: "Add Long text" }).click();
  await page.getByLabel("Question 5 text").fill("Anything else?");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("All changes saved");
  await shot("builder-rules.png");
  await page.reload();
  if ((await page.getByLabel("Question 3 rule value").inputValue()) !== "Yes") throw new Error("rule not saved");
});

await step("file upload, signed webhook and email notification", async () => {
  const { createServer } = await import("node:http");
  const { createHmac } = await import("node:crypto");
  const got = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => { got.push({ headers: req.headers, body }); res.writeHead(200).end("ok"); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    await page.goto(`${base}/app`);
    await page.getByRole("link", { name: "Job application" }).click();
    await page.waitForURL(/\/app\/f\//);
    const jobUrl = page.url();
    await tab("Share");
    const hook = page.getByRole("form", { name: "Webhook" });
    await hook.getByLabel("Webhook address").fill(`http://localhost:${port}/hook`);
    await hook.getByRole("button", { name: "Save address" }).click();
    await see("Webhook saved");
    const secret = await page.getByLabel("Signing secret", { exact: true }).inputValue();
    if (!secret.startsWith("whsec_")) throw new Error("no signing secret");
    await page.getByRole("form", { name: "Webhook" }).getByRole("button", { name: "Send a test" }).click();
    await see("Test delivered (200)");
    const check = (r) => {
      const ts = r.headers["x-formforge-timestamp"];
      const want = `sha256=${createHmac("sha256", secret).update(`${ts}.${r.body}`).digest("hex")}`;
      if (r.headers["x-formforge-signature"] !== want) throw new Error("webhook signature does not match");
      return JSON.parse(r.body);
    };
    if (check(got[0]).event !== "test") throw new Error("test event missing");
    const mail = page.getByRole("form", { name: "Email notifications" });
    await mail.getByLabel("Notification emails").fill("hr@example.com");
    await mail.getByRole("button", { name: "Save" }).click();
    await see("Notifications saved");
    const link = await page.getByLabel("Public form link", { exact: true }).inputValue();

    const v = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    watch(v);
    current = v;
    await v.goto(link);
    await v.getByLabel("Full name").fill("Kofi Mensah");
    await v.getByLabel("Email").fill("kofi@example.com");
    await v.getByText("Support specialist").click();
    if (await v.getByText("Link to your work (optional)").isVisible()) throw new Error("portfolio shown for support role");
    await v.getByLabel("Your CV").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("<svg onload=alert(1)>") });
    await v.getByRole("button", { name: "Send" }).click();
    await see("Please attach a PDF, an image", v);
    await v.getByLabel("Your CV").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% Kofi Mensah CV\n") });
    await v.getByRole("button", { name: "Send" }).click();
    await see("Sent!", v);
    current = page;
    await v.context().close();

    for (let i = 0; i < 40 && got.length < 2; i++) await page.waitForTimeout(250);
    if (got.length < 2) throw new Error("webhook for the answer did not arrive");
    const sub = check(got[1]).submission;
    const ids = sub.answers.map((a) => a.id);
    if (!ids.includes("cv") || ids.includes("portfolio")) throw new Error(`webhook answers: ${ids}`);
    if (!/^cv\.pdf \(\d+ B\)$/.test(sub.answers.find((a) => a.id === "cv").value)) throw new Error("file answer text");

    await page.goto(`${jobUrl}?tab=answers`);
    const href = await page.locator("a.file-link", { hasText: "cv.pdf" }).getAttribute("href");
    const dl = await page.request.get(`${base}${href}`);
    if (dl.headers()["content-type"] !== "application/pdf" || !(await dl.text()).startsWith("%PDF")) throw new Error("file download wrong");
    const anon = await (await browser.newContext()).request.get(`${base}${href}`);
    if (anon.status() !== 401) throw new Error(`file without sign-in returned ${anon.status()}`);

    await tab("Share");
    await page.getByRole("list", { name: "Recent deliveries" }).getByText("Answer #1").waitFor();
    await see("1 email waiting");
    await see("New answer #1 to “Job application”");
    await shot("delivery.png");
  } finally {
    server.close();
  }
});

await step("data retention: answers past the limit are deleted automatically", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: "Spring survey 2026" }).click();
  await page.waitForURL(/\/app\/f\//);
  const url = page.url();
  await tab("Share");
  const ret = page.getByRole("form", { name: "Data retention" });
  await ret.getByLabel("Keep answers").selectOption({ label: "Delete after 30 days" });
  await ret.getByRole("button", { name: "Save" }).click();
  await see("12 answers are older than that and will be deleted the next time the app is opened.");
  if ((await page.getByLabel("Keep answers").inputValue()) !== "30") throw new Error("saved setting not shown after saving");
  await page.reload();
  await see("12 answers deleted so far.");
  await shot("retention.png");
  await page.goto(`${url}?tab=answers`);
  await see("0 answers");
});

await step("draft a form from a description (built-in, no AI key)", async () => {
  await page.goto(`${base}/app`);
  await page.locator("summary", { hasText: "New form" }).click();
  const box = page.getByRole("textbox", { name: "Describe your form" });
  await box.fill("form");
  await page.getByRole("button", { name: "Draft the form" }).click();
  await see("Describe the form in a sentence");
  await page.getByRole("textbox", { name: "Describe your form" }).fill("A volunteer sign-up asking for name, email, phone, which days they can help (Sat, Sun, Mon), T-shirt size, do they have a car and anything else");
  await shot("describe.png");
  await page.getByRole("button", { name: "Draft the form" }).click();
  await page.waitForURL(/\/app\/f\/[0-9a-f-]+\?made=built-in$/);
  await see("Drafted from your description by the built-in rules");
  if ((await page.getByLabel("Form title").inputValue()) !== "Volunteer sign-up") throw new Error("title not drafted");
  if ((await page.getByLabel("Question 4 type").inputValue()) !== "multi") throw new Error("days should be checkboxes");
  if ((await page.getByLabel("Question 4 options").inputValue()) !== "Sat\nSun\nMon") throw new Error("options not drafted");
  if ((await page.getByLabel("Question 6 text").inputValue()) !== "Do you have a car?") throw new Error("yes/no question not drafted");
});

await step("suggest better wording for a question", async () => {
  await page.getByLabel("Question 7 text").fill("HOW GREAT WAS THE EVENT");
  await page.getByRole("button", { name: "Suggest better wording for question 7" }).click();
  const box = page.getByRole("status", { name: "Wording suggestion for question 7" });
  await box.getByText("“How was the event?”").waitFor();
  await box.getByText("Capital letters read as shouting.").waitFor();
  await box.getByText(/hints at the answer/).waitFor();
  await shot("wording.png");
  await box.getByRole("button", { name: "Use this" }).click();
  if ((await page.getByLabel("Question 7 text").inputValue()) !== "How was the event?") throw new Error("suggestion not applied");
  await page.getByRole("button", { name: "Suggest better wording for question 2" }).click();
  await page.getByRole("status", { name: "Wording suggestion for question 2" }).getByText("This question reads well.").waitFor();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await see("All changes saved");
});

await step("other workspaces cannot see the form", async () => {
  const other = await (await browser.newContext()).newPage();
  await other.goto(base);
  await other.getByRole("button", { name: /Try the live demo/ }).first().click();
  await other.waitForURL(/\/app$/, { timeout: 30000 });
  const res = await other.goto(newFormUrl);
  if (res.status() !== 404) throw new Error(`another workspace opened the form: ${res.status()}`);
  const csv = await other.request.get(`${base}/api/forms/${newFormUrl.split("/f/")[1]}/csv`);
  if (csv.status() !== 404) throw new Error(`another workspace got the CSV: ${csv.status()}`);
  await other.context().close();
});

await step("duplicate and delete a form", async () => {
  await page.goto(newFormUrl);
  await page.getByRole("button", { name: "Duplicate" }).click();
  await page.waitForURL((u) => u.toString() !== newFormUrl && /\/app\/f\//.test(u.toString()));
  await see("Bug bash sign-up (tab 2) (copy)");
  await tab("Share");
  await page.getByRole("button", { name: "Delete this form" }).click();
  await page.waitForURL(/\/app$/);
  // the card's name is its whole visible text ("Live 12 questions <title> …"), so find the title inside it (not the deleted copy)
  await page.getByRole("link", { name: /Bug bash sign-up \(tab 2\)(?! \(copy\))/ }).waitFor();
  if (await page.getByRole("link", { name: /\(copy\)/ }).count()) throw new Error("deleted copy still listed");
});

await step("mobile layout", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  watch(m);
  await m.goto(base);
  await m.getByRole("button", { name: /Try the live demo/ }).first().click();
  await m.waitForURL(/\/app$/, { timeout: 30000 });
  await m.getByRole("link", { name: "Customer feedback" }).click();
  await m.getByLabel("Form title").waitFor();
  for (const url of [m.url(), `${m.url()}?tab=analytics`, publicUrl]) {
    await m.goto(url);
    await m.waitForLoadState("networkidle");
    if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`sideways scroll on ${url}`);
  }
  await m.goto(feedbackUrl.replace(/\/app\/f\/.*/, "/app"));
  await m.waitForLoadState("networkidle");
  // caret "initial": hiding the caret styles text boxes, which React would see as a mismatch if it is still starting up.
  await m.screenshot({ path: path.join(shots, "mobile.png"), caret: "initial" });
  await m.context().close();
});

await step("no browser errors", async () => {
  const real = errors.filter((e) => !/Failed to load resource: the server responded with a status of 40[14]/.test(e));
  if (real.length) {
    console.log(real.join("\n---\n"));
    throw new Error(real.slice(0, 3).join(" | "));
  }
});

await browser.close();
