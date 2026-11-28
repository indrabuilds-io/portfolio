// TeamBoard end-to-end check.
// Usage: node tests/e2e.mjs [baseUrl]   (app must be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9803";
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
const column = (name) => page.getByRole("region", { name, exact: true });
const card = (title) => page.locator("article.task", { hasText: title });

await step("landing page", async () => {
  await page.goto(base);
  await see("Plan the work.");
  await shot("landing.png");
});

await step("demo opens the projects", async () => {
  await page.getByRole("button", { name: /Try the live demo/ }).first().click();
  await page.waitForURL(/\/app$/, { timeout: 30000 });
  await see("Website relaunch");
  await see("Mobile app v2");
  await shot("projects.png");
});

await step("board shows columns and tasks", async () => {
  await page.getByRole("link", { name: /Website relaunch/ }).click();
  await page.waitForURL(/\/app\/p\//);
  for (const c of ["To do", "In progress", "Review", "Done"]) await column(c).waitFor();
  await card("Write homepage copy").waitFor();
  await shot("board.png");
});

await step("drag a task to another column (saved after reload)", async () => {
  await card("Set up blog with categories").dragTo(column("Review").locator(".col-body"));
  await column("Review").locator("article.task", { hasText: "Set up blog with categories" }).waitFor();
  await page.waitForTimeout(800);
  await page.reload();
  await column("Review").locator("article.task", { hasText: "Set up blog with categories" }).waitFor();
});

await step("reorder inside a column", async () => {
  const todo = column("To do");
  const titles = async () => todo.locator(".task-title").allInnerTexts();
  const before = await titles();
  const last = before.at(-1);
  await todo.locator("article.task", { hasText: last }).dragTo(todo.locator("article.task").first(), { targetPosition: { x: 40, y: 5 } });
  await page.waitForTimeout(800);
  await page.reload();
  const after = await titles();
  if (after[0] !== last) throw new Error(`expected "${last}" first, got "${after[0]}"`);
});

await step("move menu works without dragging", async () => {
  await card("Collect 5 customer logos").hover();
  await page.getByLabel("Move “Collect 5 customer logos” to").selectOption({ label: "Done" });
  await column("Done").locator("article.task", { hasText: "Collect 5 customer logos" }).waitFor();
});

await step("quick add a task", async () => {
  await column("To do").getByRole("button", { name: "Add task" }).click();
  await page.getByLabel("New task in To do").fill("Plan launch party");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await column("To do").locator("article.task", { hasText: "Plan launch party" }).waitFor();
});

await step("task details: edit, checklist, comment", async () => {
  await page.getByRole("link", { name: "Plan launch party" }).click();
  const drawer = page.getByRole("dialog", { name: "Task details" });
  await drawer.waitFor();
  await drawer.getByLabel("Description").fill("Book a venue and send invites.");
  await drawer.getByLabel("Assignee").selectOption({ label: "Mei Chen" });
  await drawer.getByLabel("Priority").selectOption("high");
  await drawer.getByLabel("Labels").fill("event, fun");
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.getByLabel("New checklist item").fill("Book venue");
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await drawer.getByRole("checkbox", { name: "Book venue" }).click();
  await drawer.getByRole("checkbox", { name: "Book venue", checked: true }).waitFor();
  await drawer.getByLabel("Comment").fill("Friday at 6 works for everyone.");
  await drawer.getByRole("button", { name: "Comment" }).click();
  await see("Friday at 6 works for everyone.");
  await shot("task.png");
  await page.getByRole("link", { name: "Close", exact: true }).click();
  const c = card("Plan launch party");
  await c.getByText("event").waitFor();
  await c.getByText("1/1").waitFor();
});

await step("filter by person and text", async () => {
  await page.getByRole("button", { name: "MC" }).first().click();
  if (await card("Write homepage copy").count()) throw new Error("filter by person did not hide others");
  await card("Plan launch party").waitFor();
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByLabel("Filter tasks").fill("pricing");
  await card("Design pricing page").waitFor();
  if (await card("Write homepage copy").count()) throw new Error("text filter did not hide others");
  await page.getByRole("button", { name: "Clear" }).click();
});

await step("milestones and blocked tasks show on the board", async () => {
  const ms = page.getByRole("region", { name: "Milestones" });
  await ms.getByText("Content ready").waitFor();
  await ms.getByText("Launch", { exact: true }).waitFor();
  await card("Design pricing page").getByText("Blocked").waitFor(); // waits for "Write homepage copy"
  await card("Set up analytics events").getByText("Blocked").waitFor();
  if (await card("Write homepage copy").getByText("Blocked").count()) throw new Error("unblocked task marked blocked");
  await page.getByText(/^\d+ blocked$/).waitFor();
  await ms.getByText("Milestone", { exact: true }).click();
  await page.getByLabel("Milestone name").fill("Press day");
  await page.getByLabel("Milestone due date").fill(new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Add milestone" }).click();
  await ms.getByText("Press day").waitFor();
  await ms.locator(".ms", { hasText: "Press day" }).locator(".ms-badge", { hasText: "No tasks" }).waitFor();
  await shot("milestones.png");
});

await step("dependencies: add a blocker, refuse a loop, remove it; set a milestone", async () => {
  await page.getByRole("link", { name: "Plan launch party" }).click();
  let deps = page.getByRole("region", { name: "Dependencies" });
  await deps.getByText("This task can start any time").waitFor();
  await deps.getByLabel("Blocked by task").selectOption({ label: "Cookie banner" });
  await deps.getByRole("button", { name: "Add blocker" }).click();
  await deps.getByRole("link", { name: "Cookie banner" }).waitFor();
  await card("Plan launch party").getByText("Blocked").waitFor();
  await page.getByRole("dialog", { name: "Task details" }).getByLabel("Milestone").selectOption({ label: "Launch" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("region", { name: "Milestones" }).locator(".ms", { hasText: "Launch" }).getByText(/\/9 done/).waitFor();
  await shot("dependencies.png");
  // Loop: Cookie banner cannot wait for Plan launch party, which already waits for it.
  await deps.getByRole("link", { name: "Cookie banner" }).click();
  await page.waitForURL(/task=/);
  deps = page.getByRole("region", { name: "Dependencies" });
  await deps.getByText("Blocking:").waitFor();
  await deps.getByLabel("Blocked by task").selectOption({ label: "Plan launch party" });
  await deps.getByRole("button", { name: "Add blocker" }).click();
  await deps.getByText("would make a loop").waitFor();
  await deps.getByRole("link", { name: "Plan launch party" }).click();
  await page.waitForURL(/task=/);
  deps = page.getByRole("region", { name: "Dependencies" });
  await deps.getByRole("button", { name: "Remove blocker “Cookie banner”" }).click();
  await deps.getByText("This task can start any time").waitFor();
  await page.getByRole("link", { name: "Close", exact: true }).click();
  if (await card("Plan launch party").getByText("Blocked").count()) throw new Error("still blocked after removing blocker");
});

await step("my next best action ranks work and explains why", async () => {
  await page.goto(`${base}/app`);
  const hero = page.getByRole("region", { name: "Your next best action" });
  await hero.getByRole("link", { name: "Write homepage copy" }).waitFor();
  await hero.getByText("Unblocks 1 task").waitFor();
  await hero.getByRole("link", { name: /See all/ }).click();
  await page.waitForURL(/\/app\/next/);
  const list = page.getByRole("region", { name: "Ranked next steps" });
  const first = list.getByRole("link").first();
  await first.getByText("Write homepage copy").waitFor();
  for (const why of ["Due in 2 days", "High priority", "Unblocks 1 task", "Already in progress", "Milestone due in 5 days"]) await first.getByText(why).waitFor();
  // "Collect 5 customer logos" was moved to Done earlier, so this task is no longer blocked and is ranked.
  await list.getByText("Write 3 customer stories").waitFor();
  await page.getByRole("region", { name: "Approaching deadlines" }).getByText("Write homepage copy").waitFor();
  await page.getByRole("region", { name: "Blocked work" }).getByText("None of your tasks are waiting for others.").waitFor();
  await shot("next-best-action.png");
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Website relaunch/ }).click();
  await page.waitForURL(/\/app\/p\//);
});

await step("list view: grouped, sortable, task opens without leaving the view", async () => {
  const views = page.getByRole("navigation", { name: "View" });
  await views.getByRole("link", { name: "List" }).click();
  await page.waitForURL(/view=list/);
  await page.getByRole("region", { name: "List: In progress" }).getByRole("link", { name: "Write homepage copy" }).waitFor();
  await page.getByRole("navigation", { name: "Sort tasks" }).getByRole("link", { name: "Priority" }).click();
  await page.waitForURL(/sort=priority/);
  const first = await page.getByRole("region", { name: "List: To do" }).locator(".task-title").first().innerText();
  if (first !== "Plan launch party") throw new Error(`priority sort: first is "${first}"`);
  await shot("list.png");
  await page.getByRole("region", { name: "List: To do" }).getByRole("link", { name: "Plan launch party" }).click();
  await page.getByRole("dialog", { name: "Task details" }).waitFor();
  if (!/view=list/.test(page.url())) throw new Error("opening a task left the list view");
  await page.getByRole("link", { name: "Close", exact: true }).click();
  await page.waitForURL((u) => /view=list/.test(u.href) && !/task=/.test(u.href));
});

await step("calendar view: tasks on their due day, month navigation", async () => {
  await page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Calendar" }).click();
  await page.waitForURL(/view=calendar/);
  const due = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10); // "Write homepage copy" is due in 2 days
  await page.goto(`${page.url().split("?")[0]}?view=calendar&m=${due.slice(0, 7)}`);
  await page.getByRole("gridcell", { name: due }).getByRole("link", { name: /Write homepage copy/ }).waitFor();
  await shot("calendar.png");
  const label = await page.getByRole("grid").getAttribute("aria-label");
  await page.getByRole("link", { name: "Next month" }).click();
  await page.waitForURL((u) => u.href.includes("m=") && !u.href.includes(`m=${due.slice(0, 7)}`));
  if ((await page.getByRole("grid").getAttribute("aria-label")) === label) throw new Error("month did not change");
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("gridcell", { name: new Date().toISOString().slice(0, 10) }).waitFor();
});

await step("timeline view: bars grouped by milestone", async () => {
  await page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Timeline" }).click();
  await page.waitForURL(/view=timeline/);
  const content = page.getByRole("region", { name: "Timeline: Content ready" });
  await content.getByRole("link", { name: "Write homepage copy" }).waitFor();
  await content.getByText(/◆/).waitFor();
  await page.getByRole("region", { name: "Timeline: Launch" }).getByRole("link", { name: "Design pricing page" }).waitFor();
  const bars = await page.locator(".tl-bar").count();
  if (bars < 10) throw new Error(`only ${bars} bars`);
  await shot("timeline.png");
  await page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Board" }).click();
  await page.waitForURL((u) => !u.href.includes("view="));
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

await step("mentions: @name notifies a teammate and is highlighted", async () => {
  await page.getByRole("link", { name: "Write homepage copy" }).first().click();
  const drawer = page.getByRole("dialog", { name: "Task details" });
  await drawer.getByLabel("Comment").fill("@Mei please review the hero before lunch");
  await drawer.getByRole("button", { name: "Comment" }).click();
  await drawer.getByText("Notified 1 person").waitFor();
  await drawer.locator("mark.mention", { hasText: "@Mei" }).waitFor();
});

await step("attachments: upload, preview, refuse unsafe files, remove", async () => {
  const drawer = page.getByRole("dialog", { name: "Task details" });
  const files = drawer.getByRole("region", { name: "Attachments" });
  await files.getByLabel("Choose files to attach").setInputFiles({ name: "hero-mockup.png", mimeType: "image/png", buffer: PNG });
  await files.getByRole("button", { name: "Upload" }).click();
  await files.locator(".file-name", { hasText: "hero-mockup.png" }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll(".file-chip img")].some((i) => i.complete && i.naturalWidth > 0));
  await files.getByLabel("Choose files to attach").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("<script>alert(1)</script>") });
  await files.getByRole("button", { name: "Upload" }).click();
  await files.getByText("does not look like a plain text log").waitFor();
  await shot("attachments.png");
  await page.getByRole("link", { name: "Close", exact: true }).click();
  await card("Write homepage copy").getByTitle("Attachments").waitFor();
  await page.getByRole("link", { name: "Write homepage copy" }).first().click();
  await page.getByRole("button", { name: "Remove file hero-mockup.png" }).click();
  await page.locator(".file-name", { hasText: "hero-mockup.png" }).waitFor({ state: "detached" });
  await page.getByRole("link", { name: "Close", exact: true }).click();
});

await step("notifications: unread count, open the task, mark all read", async () => {
  const navLink = page.getByRole("link", { name: /Notifications/ }).first();
  await navLink.getByText("1").waitFor();
  await navLink.click();
  await page.waitForURL(/\/app\/notifications/);
  await page.getByRole("button", { name: /^Unread: Priya Shah mentioned you on “Design pricing page”/ }).click();
  await page.waitForURL(/task=/);
  await page.getByRole("dialog", { name: "Task details" }).getByText("can you check the plan names").waitFor();
  await page.goto(`${base}/app/notifications`);
  if (await page.getByRole("button", { name: /^Unread:/ }).count()) throw new Error("opened notification still unread");
  await shot("notifications.png");
});

await step("repeating task: finishing it creates the next one", async () => {
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Q1 marketing/ }).click();
  await page.waitForURL(/\/app\/p\//);
  await card("Weekly newsletter").getByLabel("Repeats weekly").waitFor();
  await card("Weekly newsletter").hover();
  await page.getByLabel("Move “Weekly newsletter” to").selectOption({ label: "Done" });
  await column("Done").locator("article.task", { hasText: "Weekly newsletter" }).waitFor();
  const next = column("To do").locator("article.task", { hasText: "Weekly newsletter" });
  await next.waitFor();
  await next.getByLabel("Repeats weekly").waitFor();
  await next.getByText("0/3").waitFor(); // checklist copied, unticked
  if (await column("Done").locator("article.task", { hasText: "Weekly newsletter" }).getByLabel("Repeats weekly").count())
    throw new Error("finished copy still repeats");
  await see("repeats: next one is due");
});

await step("templates: new project from a template, save a project as a template", async () => {
  await page.goto(`${base}/app`);
  await page.getByText("New project").click();
  await page.getByLabel("Project name").fill("Spring sprint");
  await page.getByLabel("Start from").selectOption({ label: "Two-week sprint · 6 tasks" });
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(/\/app\/p\//);
  for (const c of ["Backlog", "Code review", "Shipped"]) await column(c).waitFor();
  await card("Sprint planning").waitFor();
  await card("Retrospective").getByText("0/2").waitFor();
  await page.getByText("Save as template").click();
  await page.getByLabel("Template name").fill("Our sprint");
  await page.getByRole("button", { name: "Save template" }).click();
  await see("Saved “Our sprint”");
  await page.goto(`${base}/app`);
  await page.getByText("New project").click();
  await page.getByLabel("Start from").locator("optgroup[label='Your templates'] option", { hasText: "Our sprint" }).waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Website relaunch/ }).click();
  await page.waitForURL(/\/app\/p\//);
});

await step("deadline-risk warning opens the project report", async () => {
  const banner = page.getByRole("status").filter({ hasText: "may miss" });
  await banner.waitFor();
  await banner.click();
  await page.waitForURL(/\/report$/);
  const health = page.getByRole("region", { name: "Project health" });
  await health.getByText("/100").waitFor();
  await health.getByText(/late task/).waitFor();
  const risks = page.getByRole("region", { name: "Deadline risks" });
  await risks.getByRole("link", { name: /Mobile navigation menu/ }).getByText(/day late/).waitFor();
  await see("Website relaunch is");
  await page.getByRole("region", { name: "Milestone status" }).getByText("Content ready").waitFor();
  await page.getByRole("region", { name: "Workload" }).getByText("Alex Morgan").waitFor();
  await page.getByRole("region", { name: "Weekly progress" }).getByRole("img").waitFor();
  await shot("report.png");
  await page.getByRole("link", { name: "Back to the board" }).click();
  await page.waitForURL(/\/app\/p\/[^/]+$/);
});

await step("draft tasks from a sentence, review, add only the chosen ones", async () => {
  await page.locator("summary", { hasText: "Draft tasks" }).click();
  await page.getByLabel("Describe the work in a sentence")
    .fill("Book the venue by Friday, send invitations for Mei next week and urgent: order the catering tomorrow");
  await page.getByRole("button", { name: "Draft tasks", exact: true }).click();
  const group = page.getByRole("group", { name: "Drafted tasks" });
  await group.waitFor();
  await group.getByText("Built-in").waitFor();
  const titles = await group.getByRole("textbox").evaluateAll((els) => els.map((e) => e.value));
  if (titles.join("|") !== "Book the venue|Send invitations|Order the catering") throw new Error(`drafts: ${titles.join("|")}`);
  await group.getByText("Mei", { exact: true }).waitFor();
  await group.getByText("High", { exact: true }).waitFor();
  await shot("draft-tasks.png");
  await group.getByLabel("Keep “Order the catering”").uncheck();
  await group.getByRole("button", { name: "Add 2 tasks" }).click();
  await see("Added 2 tasks to the first column.");
  await column("To do").locator("article.task", { hasText: "Book the venue" }).waitFor();
  await column("To do").locator("article.task", { hasText: "Send invitations" }).getByText("MC").waitFor();
  if (await card("Order the catering").count()) throw new Error("unticked draft was added");
  await page.locator("summary", { hasText: "Draft tasks" }).click();
});

await step("delete a task", async () => {
  await page.getByRole("link", { name: "Plan launch party" }).click();
  await page.getByRole("button", { name: "Delete task" }).click();
  await card("Plan launch party").waitFor({ state: "detached" });
});

await step("new project with default columns", async () => {
  await page.goto(`${base}/app`);
  await page.getByText("New project").click();
  await page.getByLabel("Project name").fill("Hiring plan");
  await page.getByLabel("Short description").fill("Two engineers by March.");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(/\/app\/p\//);
  await column("To do").waitFor();
  await column("Done").waitFor();
});

await step("my tasks and team", async () => {
  await page.goto(`${base}/app/my`);
  await see("Write homepage copy");
  await see("Late");
  await page.goto(`${base}/app/team`);
  await see("Diego Ramos");
});

await step("signed-out visitor cannot open a board", async () => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${base}/app`);
  await anon.waitForURL(/\/login/);
  await anon.close();
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app`);
  await page.getByRole("link", { name: /Website relaunch/ }).click();
  await card("Write homepage copy").waitFor();
  await shot("mobile.png");
});

const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) {
  console.log("✗ console errors:\n  " + real.join("\n  "));
  process.exitCode = 1;
} else console.log("✓ no console errors");
await browser.close();
