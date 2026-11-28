// OutreachOS end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9811";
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
page.on("dialog", (d) => d.accept());

const shot = (name, p = page) => p.screenshot({ path: path.join(shots, name), caret: "initial" });
const step = async (name, fn) => {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n ", e.message.split("\n")[0]);
    await shot(`fail-${name.replace(/\W+/g, "-")}.png`);
    process.exitCode = 1;
  }
};
const see = (t, p = page) => p.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
const row = (title) => page.locator("a.job-row", { hasText: title });

await step("landing page", async () => {
  await page.goto(base);
  await see("built on evidence.");
  await shot("landing.png");
});

await step("demo opens the saved jobs", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/);
  await row("Full-Stack Engineer").getByText("Brightwave").waitFor();
  await row("Full-Stack Engineer").getByText("Remote", { exact: true }).waitFor();
  await shot("jobs.png");
});

await step("search and filter by work type", async () => {
  await page.getByRole("searchbox", { name: "Search jobs" }).fill("react");
  await page.keyboard.press("Enter");
  await page.waitForURL(/q=react/);
  await row("React Developer").waitFor();
  if (await row("Senior Backend Engineer").count()) throw new Error("search did not filter");
  await page.goto(`${base}/app`);
  await page.getByRole("navigation", { name: "Work type" }).getByRole("link", { name: "Hybrid" }).click();
  await page.waitForURL(/remote=hybrid/);
  await row("Senior Backend Engineer").waitFor();
  if ((await page.locator("a.job-row").count()) !== 1) throw new Error("hybrid filter shows other jobs");
});

await step("job page: facts, skills you have, safe source link", async () => {
  await page.goto(`${base}/app`);
  await row("Full-Stack Engineer").click();
  await page.waitForURL(/\/app\/jobs\//);
  const facts = page.getByRole("region", { name: "Job facts" });
  await facts.getByText("2+ years").waitFor();
  const src = facts.getByRole("link", { name: /careers\.example\.com/ });
  if (!/noopener/.test((await src.getAttribute("rel")) ?? "")) throw new Error("source link without noopener");
  const match = page.getByRole("region", { name: "Job match and portfolio proof" });
  const ts = match.getByRole("row", { name: /^TypeScript Required/ });
  await ts.getByText("Strong").waitFor();
  await ts.getByRole("link", { name: /DocuDesk/ }).waitFor(); // a live project proves it
  const llm = match.getByRole("row", { name: /^LLM \/ AI APIs Nice to have/ });
  await llm.waitFor(); // "Nice to have: LLM APIs …" in the posting
  await match.getByRole("row", { name: /^CI\/CD Required Missing/ }).waitFor();
  await match.getByText("To close the gap").waitFor();
  await match.getByText(/You have \d+ of \d+ required skills/).waitFor();
  await shot("job.png", page);
});

await step("best match sort ranks jobs by score", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("navigation", { name: "Sort" }).getByRole("link", { name: "Best match" }).click();
  await page.waitForURL(/sort=match/);
  const scores = (await page.locator("a.job-row .badge", { hasText: "% match" }).allInnerTexts()).map((t) => parseInt(t, 10));
  if (scores.length < 5 || scores.some((v, i) => i > 0 && v > scores[i - 1])) throw new Error(`not sorted: ${scores.join(",")}`);
  await shot("best-match.png");
});

await step("pipeline: board, funnel numbers and follow-ups", async () => {
  await page.getByRole("link", { name: /Pipeline/ }).first().click();
  await page.waitForURL(/\/app\/pipeline/);
  await page.getByRole("region", { name: "Stage Interviewing" }).getByText("AI Product Engineer").waitFor();
  await page.getByRole("region", { name: "Stage Applied" }).getByText("Full-Stack Engineer").waitFor();
  await page.getByRole("region", { name: "Stage Closed" }).getByText("Junior Frontend Developer").waitFor();
  await see("50% of applications");
  const follow = page.getByRole("region", { name: "Follow-ups" });
  const late = follow.locator("li", { hasText: "Send a short thank-you note to Orbitly" });
  await late.getByText(/Late/).waitFor();
  const nav = page.getByRole("link", { name: /Pipeline/ }).first();
  await nav.getByText("2", { exact: true }).waitFor(); // one late + one due today
  await shot("pipeline.png");
  await late.getByRole("checkbox").click();
  await late.waitFor({ state: "detached" }); // done reminders leave the open list
  await nav.getByText("1", { exact: true }).waitFor();
});

await step("move an application: history and a suggested follow-up", async () => {
  await page.goto(`${base}/app`);
  await row("Full-Stack Engineer").click();
  const app = page.getByRole("region", { name: "Application" });
  await app.getByText("Applied on their careers page").waitFor();
  await app.getByLabel("Stage", { exact: true }).selectOption("interview");
  await app.getByLabel("Stage note").fill("Recruiter call booked for Monday");
  await app.getByRole("button", { name: "Move" }).click();
  await app.getByText("Reminder added: “Send a short thank-you note to Brightwave after the interview”").waitFor();
  await app.getByRole("list", { name: "Stage history" }).getByText("Applied → Interviewing").waitFor();
  await app.getByText("Recruiter call booked for Monday").waitFor();
  const rem = page.getByRole("region", { name: "Reminders for this job" });
  await rem.getByText("Send a short thank-you note to Brightwave").waitFor();
  await shot("application.png");
  await app.getByLabel("Stage", { exact: true }).selectOption("withdrawn");
  await app.getByRole("button", { name: "Move" }).click();
  await app.getByText("Moved to Withdrawn.").waitFor();
  // Closing an application closes its open reminders.
  if (await rem.getByRole("checkbox", { checked: false }).count()) throw new Error("open reminders left on a closed application");
});

await step("contacts: add a person on a job, check the email, search all contacts", async () => {
  const people = page.getByRole("region", { name: "People at this company" });
  await people.getByText("Jordan Lee").waitFor();
  await people.getByText("Add a person").click();
  await people.getByLabel("Contact name").fill("Ana Ruiz");
  await people.getByLabel("Contact role").fill("Hiring manager");
  await people.getByLabel("Contact email").fill("ana@brightwave");
  await people.getByRole("button", { name: "Add contact" }).click();
  await people.getByText("That email does not look right.").waitFor();
  await people.getByLabel("Contact email").fill("ana@brightwave.example");
  await people.getByRole("button", { name: "Add contact" }).click();
  await people.getByRole("link", { name: "ana@brightwave.example" }).waitFor();
  await page.getByRole("link", { name: "Contacts" }).first().click();
  await page.waitForURL(/\/app\/contacts/);
  await page.getByRole("searchbox", { name: "Search contacts" }).fill("meera");
  await page.keyboard.press("Enter");
  await page.waitForURL(/q=meera/);
  const list = page.getByRole("region", { name: "All contacts" });
  await list.getByText("Meera Iyer").waitFor();
  if (await list.getByText("Ana Ruiz").count()) throw new Error("search did not filter");
  await list.getByRole("link", { name: "AI Product Engineer" }).waitFor();
});

await step("drafts: written from your facts; the claims check blocks invented claims", async () => {
  await page.goto(`${base}/app`);
  await row("Full-Stack Engineer").click();
  await page.getByRole("navigation", { name: "Job sections" }).getByRole("link", { name: "Apply" }).click();
  await page.waitForURL(/tab=apply/);
  const drafts = page.getByRole("region", { name: "Drafts" });
  await drafts.getByRole("button", { name: "Write draft" }).first().click();
  const letter = drafts.getByRole("group", { name: "Cover letter" });
  const text = letter.getByLabel("Cover letter text");
  await text.waitFor();
  const body = await text.inputValue();
  for (const want of ["Dear Brightwave hiring team,", "- DocuDesk (http://localhost:9801): built with", "I haven't used CI/CD in a project yet"])
    if (!body.includes(want)) throw new Error(`draft is missing: ${want}`);
  await letter.getByText("Claims check passed").waitFor();
  if (!(await letter.getByRole("button", { name: "Copy" }).isDisabled())) throw new Error("copy allowed before approval");
  await letter.getByRole("button", { name: "Approve" }).click();
  await letter.getByText("Approved by you").waitFor();
  await shot("draft.png");
  await text.fill(body + "\nI have 5 years of Kubernetes experience and grew revenue by 40%.");
  await letter.getByRole("button", { name: "Save changes" }).click();
  await letter.getByText("Mentions Kubernetes, which is not in your skills.").waitFor();
  await letter.getByText("Has numbers or results.").waitFor();
  await letter.getByRole("button", { name: "Approve" }).click(); // approval was removed by the edit
  await letter.getByText("Fix the flagged lines first").waitFor();
});

await step("replies: a pasted email is sorted, with evidence and one-click next steps", async () => {
  await page.goto(`${base}/app`);
  await row("React Developer").click();
  await page.getByRole("navigation", { name: "Job sections" }).getByRole("link", { name: "Replies" }).click();
  await page.getByLabel("Reply text").fill("Hi Alex,\nThanks for applying. We'd like to invite you to an interview next week. Could you share your availability?");
  await page.getByRole("button", { name: "Sort this reply" }).click();
  const reply = page.getByRole("article", { name: "Reply: Interview invitation" });
  await reply.locator("blockquote", { hasText: "We'd like to invite you to an interview next week." }).waitFor();
  await shot("reply.png");
  await reply.getByRole("button", { name: "Move to Interviewing" }).click();
  await page.getByRole("region", { name: "Application" }).locator(".badge", { hasText: "Interviewing" }).waitFor();
  await page.getByRole("button", { name: /Remind me: reply to lumenly with interview times/ }).click();
  await page.getByRole("region", { name: "Reminders for this job" }).getByText("Reply to Lumenly with interview times").waitFor();
});

await step("interview prep: questions from your projects and the job's skills; notes saved", async () => {
  await page.getByRole("navigation", { name: "Job sections" }).getByRole("link", { name: "Interview prep" }).click();
  const prep = page.getByRole("region", { name: "Interview prep" });
  await prep.getByText(/Walk me through (HelpDesk Lite|TeamBoard|BugBoard|FormForge)/).first().waitFor();
  await prep.locator("ol.questions").getByText("This role uses Accessibility. How would you get productive with it in your first month?").waitFor(); // also an option in the practice picker
  await prep.getByLabel("Your practice notes").fill("Lead with the TeamBoard drag-and-drop story.");
  await prep.getByRole("button", { name: "Save notes" }).click();
  await prep.getByText("Saved").waitFor();
  await page.reload();
  if ((await prep.getByLabel("Your practice notes").inputValue()) !== "Lead with the TeamBoard drag-and-drop story.") throw new Error("notes not kept");
});

await step("offers: details, questions to ask, side-by-side comparison", async () => {
  await page.getByRole("navigation", { name: "Job sections" }).getByRole("link", { name: "Offer" }).click();
  const offer = page.getByRole("region", { name: "Offer" });
  await offer.getByLabel("Pay").fill("4500");
  await offer.getByLabel("Currency").fill("XYZ");
  await offer.getByRole("button", { name: "Save offer" }).click();
  await offer.getByText("Use a 3-letter currency code").waitFor();
  await offer.getByLabel("Currency").fill("EUR");
  await offer.getByLabel("Per", { exact: true }).selectOption("month");
  await offer.getByLabel("Contract").selectOption("contractor");
  await offer.getByRole("button", { name: "Save offer" }).click();
  await offer.getByText("€54,000").waitFor();
  await offer.getByText("How are payments made to India (currency, transfer fees, invoice schedule)?").waitFor();
  await shot("offer.png");
  await page.goto(`${base}/app`);
  await row("AI Product Engineer").click();
  await page.getByRole("navigation", { name: "Job sections" }).getByRole("link", { name: "Offer" }).click();
  const o2 = page.getByRole("region", { name: "Offer" });
  await o2.getByLabel("Pay").fill("2800000");
  await o2.getByLabel("Currency").fill("INR");
  await o2.getByLabel("Contract").selectOption("employee");
  await o2.getByLabel("Paid leave (days a year)").fill("24");
  await o2.getByRole("button", { name: "Save offer" }).click();
  await o2.getByText("Saved").waitFor();
  await page.getByRole("link", { name: "Offers" }).first().click();
  await page.waitForURL(/\/app\/offers/);
  const table = page.getByRole("table");
  await table.getByText("€54,000").waitFor();
  await table.getByText("₹28,00,000").or(table.getByText("₹2,800,000")).first().waitFor();
  await see("different currencies");
  await table.getByText("24 days").waitFor();
  await shot("offers.png");
});

await step("warning signs: a questionable listing is flagged with the sentences behind it", async () => {
  await page.goto(`${base}/app`);
  await row("Remote Data Entry Assistant").locator(".badge", { hasText: /warnings/ }).waitFor();
  if (await row("Full-Stack Engineer").locator(".badge", { hasText: /warning/ }).count()) throw new Error("normal job flagged");
  await row("Remote Data Entry Assistant").click();
  const card = page.getByRole("region", { name: "Warning signs" });
  await card.getByText("This listing shows signs of a scam").waitFor();
  await card.locator("li", { hasText: "Asks you to pay" }).getByText("A $99 training fee is required before you start.").waitFor();
  await card.locator("li", { hasText: "Contact only through a chat app" }).waitFor();
  await card.locator("li", { hasText: "Pay in crypto or gift cards" }).waitFor();
  await shot("warnings.png");
});

const FEED = `<?xml version="1.0"?><rss><channel><title>Remote board</title>
<item><title>Frontend Engineer at Quillstack</title><link>https://jobs.example.com/q/1</link>
  <description><![CDATA[<p>Remote, worldwide. React and TypeScript, 2+ years of experience.</p>]]></description></item>
<item><title>Full-Stack Engineer at Brightwave</title><link>https://jobs.example.com/b/1</link><description>Already saved</description></item>
<item><title>Just a title</title><description>No company</description></item>
</channel></rss>`;

await step("sources: feed files import only from sources whose terms you checked", async () => {
  await page.getByRole("link", { name: "Sources" }).first().click();
  await page.waitForURL(/\/app\/sources/);
  const board = page.getByRole("article", { name: "Source Remote jobs board (example)" });
  await board.getByText("Terms not checked").waitFor();
  await page.goto(`${base}/app/jobs/new?mode=feed`);
  const options = await page.getByLabel("Source", { exact: true }).locator("option").allInnerTexts();
  if (options.join("|") !== "Company careers pages") throw new Error(`unchecked source offered: ${options.join("|")}`);
  await page.goto(`${base}/app/sources`);
  await board.getByRole("button", { name: "I checked the terms" }).click();
  await board.getByLabel("What the terms allow").fill("ok");
  await board.getByRole("button", { name: "Save" }).click();
  await board.getByText("Write what the terms allow").waitFor();
  await board.getByLabel("What the terms allow").fill("Their RSS feed is offered for personal, non-commercial use.");
  await board.getByRole("button", { name: "Save" }).click();
  await board.locator(".badge", { hasText: "Terms checked" }).waitFor();
  await shot("sources.png");
  await page.goto(`${base}/app/jobs/new?mode=feed`);
  await page.getByLabel("Source", { exact: true }).selectOption({ label: "Remote jobs board (example)" });
  await page.getByLabel("Feed file").setInputFiles({ name: "board.xml", mimeType: "text/xml", buffer: Buffer.from(FEED) });
  await page.getByRole("button", { name: "Import feed" }).click();
  await see("Imported 1 job. 1 already saved, skipped. 1 had no company in the title, skipped.");
  await page.goto(`${base}/app`);
  await row("Frontend Engineer").getByText("Quillstack").waitFor();
  await page.goto(`${base}/app/sources`);
  await page.getByRole("article", { name: "Source Remote jobs board (example)" }).getByText("1 job").waitFor();
});

await step("eligibility: every job shows the India answer and the sentence behind it", async () => {
  await page.goto(`${base}/app`);
  await row("AI Product Engineer").locator(".badge", { hasText: "India-eligible" }).waitFor();
  await row("Full-Stack Engineer").locator(".badge", { hasText: "Worldwide" }).waitFor();
  await row("Junior Frontend Developer").locator(".badge", { hasText: "Restricted" }).waitFor();
  await row("Web Developer").locator(".badge", { hasText: "Not stated" }).waitFor();
  await page.getByRole("navigation", { name: "Eligibility" }).getByRole("link", { name: "Open to India" }).click();
  await page.waitForURL(/elig=open/);
  const titles = await page.locator("a.job-row .job-title").allInnerTexts();
  // Frontend Engineer came from the feed import ("Remote, worldwide").
  if (titles.sort().join("|") !== "AI Product Engineer|Frontend Engineer|Full-Stack Engineer") throw new Error(`open filter: ${titles.join("|")}`);
  await page.goto(`${base}/app`);
  await row("Junior Frontend Developer").click();
  const card = page.getByRole("region", { name: "Eligibility" });
  await card.locator("blockquote.evidence mark", { hasText: "US only" }).waitFor();
  await card.getByText("19:30–03:30 IST").waitFor();
  await card.getByText("Only 3.5 h fall before 23:00 IST.").waitFor();
  await shot("eligibility.png");
});

await step("eligibility: your own check with the employer overrides an unclear posting", async () => {
  await page.goto(`${base}/app`);
  await row("Web Developer").click();
  const card = page.getByRole("region", { name: "Eligibility" });
  await card.getByText("No sentence about location was found.").waitFor();
  await card.getByRole("button", { name: "I checked with the employer" }).click();
  await card.getByLabel("Yes, they told me").check();
  await card.getByLabel("How you know (optional)").fill("Recruiter email, 20 Nov");
  await card.getByRole("button", { name: "Save answer" }).click();
  await card.getByText("Confirmed: open to India").waitFor();
  await card.getByText("“Recruiter email, 20 Nov”").waitFor();
  await card.getByText("From the posting:").getByText("Not stated").waitFor(); // the text check is still shown
  await page.goto(`${base}/app?elig=open`);
  await row("Web Developer").getByText("Confirmed: open to India").waitFor();
});

const POSTING = `React Native Engineer at Tidewater Apps
Location: Remote (Europe or India)
Salary: €45,000 - €60,000 per year

Tidewater Apps is hiring. 3+ years of experience with React Native, TypeScript and REST APIs. Testing with Jest.`;

await step("paste a posting: fields are read, checked, saved; duplicates refused", async () => {
  await page.goto(`${base}/app/jobs/new`);
  await page.getByLabel("Paste the job posting").fill(POSTING);
  if ((await page.getByLabel("Job title").inputValue()) !== "React Native Engineer") throw new Error("title not read");
  if ((await page.getByLabel("Company").inputValue()) !== "Tidewater Apps") throw new Error("company not read");
  await page.getByLabel("Skills found").getByText("React Native").waitFor();
  await page.getByLabel("Salary (as written)").fill("€45k–€60k");
  await page.getByLabel("Link to the original (optional)").fill("https://careers.example.com/tidewater/rn");
  await shot("paste.png");
  await page.getByRole("button", { name: "Save job" }).click();
  await page.waitForURL(/\/app\/jobs\/[0-9a-f-]{36}$/);
  await page.getByRole("heading", { name: "React Native Engineer" }).waitFor();
  await see("€45k–€60k");
  await page.goto(`${base}/app/jobs/new`);
  await page.getByLabel("Paste the job posting").fill(POSTING.replace("React Native Engineer at", "React native engineer at"));
  await page.getByRole("button", { name: "Save job" }).click();
  await see("You already saved this job.");
  await page.getByRole("link", { name: "Open the saved job" }).click();
  await page.waitForURL(/\/app\/jobs\/[0-9a-f-]{36}$/);
});

await step("CSV import: adds new jobs, skips duplicates and incomplete rows", async () => {
  await page.goto(`${base}/app/jobs/new`);
  await page.getByRole("navigation", { name: "How to add" }).getByRole("link", { name: "Import CSV" }).click();
  await page.waitForURL(/mode=csv/);
  const csv = [
    "Job Title,Company,Link,Location,Description",
    'Platform Engineer,Quillstack,https://careers.example.com/quill,"Remote, worldwide","Node.js, PostgreSQL and AWS. 2+ years of experience."',
    "Full-Stack Engineer,Brightwave,,,already saved",
    "No company here,,,,",
  ].join("\n");
  await page.getByLabel("CSV file").setInputFiles({ name: "jobs.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Import" }).click();
  await see("Imported 1 job. 1 already saved, skipped. Row 4 had no title or company.");
  await page.getByRole("link", { name: "See jobs" }).click();
  await row("Platform Engineer").getByText("Quillstack").waitFor();
});

await step("profile: edit, skills with evidence, projects", async () => {
  await page.getByRole("link", { name: "My profile" }).first().click();
  await page.waitForURL(/\/app\/profile/);
  const profile = page.getByRole("form", { name: "Profile" });
  await profile.getByLabel("Headline").fill("Full-stack developer · Next.js, TypeScript, PostgreSQL");
  await profile.getByRole("button", { name: "Save profile" }).click();
  await profile.getByText("Saved").waitFor();
  const projects = page.getByRole("region", { name: "Projects" });
  if ((await projects.getByRole("article").count()) !== 10) throw new Error("expected the 10 portfolio projects");
  const skills = page.getByRole("region", { name: "Skills" });
  await skills.getByLabel("New skill", { exact: true }).fill("GraphQL");
  await skills.getByLabel("New skill level").selectOption("learning");
  await skills.getByRole("button", { name: "Add skill" }).click();
  await skills.getByLabel("GraphQL level").waitFor();
  await skills.getByText("1 without evidence").waitFor();
  await skills.getByLabel("New skill", { exact: true }).fill("graphql");
  await skills.getByRole("button", { name: "Add skill" }).click();
  await skills.getByText("“graphql” is already in your skills.").waitFor();
  await skills.getByLabel("GraphQL evidence").fill("Course project: a small GraphQL API");
  await skills.getByRole("button", { name: "Save GraphQL" }).click();
  await skills.getByText("1 without evidence").waitFor({ state: "detached" });
  await shot("profile.png");
  await skills.getByRole("button", { name: "Remove GraphQL" }).click();
  await skills.getByLabel("GraphQL level").waitFor({ state: "detached" });
});

await step("delete a job", async () => {
  await page.goto(`${base}/app`);
  await row("Web Developer").click();
  await page.waitForURL(/\/app\/jobs\//);
  await page.getByRole("button", { name: "Delete job" }).click();
  await page.waitForURL(/\/app$/);
  if (await row("Web Developer").count()) throw new Error("job not deleted");
});

await step("signed-out visitor cannot open the app", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await row("Full-Stack Engineer").waitFor();
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
