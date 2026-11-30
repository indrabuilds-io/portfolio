// Portfolio website end-to-end check (Part 3 of the plan).
// Usage: node tests/e2e.mjs [baseUrl]   (the site and the 11 app demos should be running)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:9800";
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, "..", ".shots");
mkdirSync(shots, { recursive: true });
const facts = JSON.parse(readFileSync(path.join(here, "..", "lib", "facts.json"), "utf8"));
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);

const errors = [];
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const watch = (p) => {
  p.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} [on ${p.url()}]`));
  p.on("pageerror", (e) => errors.push(String(e)));
};
watch(page);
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
const STAGES = ["Problem", "Target users", "User pain points", "Existing workflow limitations", "Product solution", "User journey",
  "Technical architecture", "Database design", "API implementation", "Important technical decisions", "Trade-offs",
  "AI capabilities", "Security and permissions", "Testing", "Challenges and debugging", "Final outcome", "Evidence of results",
  "User feedback", "Future improvements"];
const sec = (name) => `#s${STAGES.indexOf(name) + 1}`;

await step("hero: plan headline, description, stack and numbers counted from the code", async () => {
  await page.goto(base, { waitUntil: "networkidle" });
  const h1 = (await page.locator("h1").innerText()).trim();
  if (h1 !== "Building Intelligent Software That Solves Real Problems.") throw new Error(`headline: ${h1}`);
  await page.getByText("AI-Native Full-Stack Developer building complete, modern web applications").first().waitFor();
  const stack = page.getByLabel("Core stack");
  for (const s of ["TypeScript", "React 19", "Next.js 16", "PostgreSQL"]) await stack.getByText(s, { exact: true }).waitFor();
  const k = page.getByLabel("Portfolio in numbers");
  for (const n of [11, facts.totals.tables, facts.totals.e2e, facts.totals.unit]) await k.getByText(String(n), { exact: true }).first().waitFor(); // two counts can be equal
  await page.getByRole("link", { name: "CV" }).first().waitFor();
  // The three hero screenshots are links to their own live demos (new tab), with a hover label.
  const heroLinks = await page.locator(".h-visual a.h-shot").evaluateAll((as) => as.map((a) => ({ href: a.href, t: a.target, l: a.getAttribute("aria-label") })));
  if (heroLinks.length !== 3 || new Set(heroLinks.map((h) => h.href)).size !== 3 || heroLinks.some((h) => !/^https?:\/\//.test(h.href) || h.t !== "_blank" || !/live demo$/.test(h.l))) throw new Error(`hero demo links: ${JSON.stringify(heroLinks)}`);
  await page.locator(".h-visual a.h-shot-2").hover();
  if ((await page.locator(".h-shot-2 .h-shot-go").evaluate((e) => getComputedStyle(e).opacity)) === "0") await page.waitForTimeout(400);
  // The 11-app dock jumps to each product card.
  if ((await page.getByRole("navigation", { name: "Jump to a product" }).locator("a").count()) !== 11) throw new Error("app dock should list 11 apps");
  await shot("hero.png");
});

await step("featured: DocuDesk, HelpDesk Lite, TeamBoard, OutreachOS with every card field", async () => {
  const names = ["DocuDesk", "HelpDesk Lite", "TeamBoard", "OutreachOS"];
  const cards = page.locator("#featured article");
  if ((await cards.count()) !== 4) throw new Error(`${await cards.count()} featured cards`);
  for (const [i, name] of names.entries()) {
    const c = cards.nth(i);
    if ((await c.getAttribute("aria-label")) !== name) throw new Error(`featured #${i + 1} is ${await c.getAttribute("aria-label")}`);
    await c.getByText("Details", { exact: true }).click(); // the plan's facts sit behind "Details" (less text on first look)
    for (const label of ["Problem solved", "What people use today", "Key workflow", "Signature capability"]) await c.getByText(label, { exact: true }).waitFor();
    // Video slot: no link set in dev, so no video button and no empty player.
    if (await c.getByRole("link", { name: /demo video/ }).count()) throw new Error(`${name}: video button without a video`);
    if ((await c.locator(".flow li").count()) < 3) throw new Error(`${name}: workflow too short`);
    if ((await c.getByLabel("Technologies").locator(".chip").count()) < 3) throw new Error(`${name}: technologies missing`);
    const demo = await c.getByRole("link", { name: /Live demo/ }).getAttribute("href");
    if (!/^https?:\/\//.test(demo)) throw new Error(`${name}: demo link ${demo}`);
    await c.getByRole("link", { name: /Case study/ }).waitFor();
    await c.getByText(/Code on GitHub at launch|Code/).first().waitFor();
    await c.locator(".feat-shot img").evaluate((img) => img.complete || new Promise((r) => (img.onload = r)));
  }
  await page.locator("#featured").scrollIntoViewIfNeeded();
  await shot("featured.png");
});

await step("all 11 products: each with its own signature, and every demo link answers", async () => {
  const cards = page.locator("#products article");
  if ((await cards.count()) !== 11) throw new Error(`${await cards.count()} product cards`);
  await cards.locator("details.more").evaluateAll((ds) => ds.forEach((d) => { d.open = true; }));
  if ((await cards.locator("img").count()) !== 11) throw new Error("every product card shows its screen");
  const sigs = new Set(await cards.locator(".sig strong").allInnerTexts());
  if (sigs.size !== 11) throw new Error("two products share a signature capability");
  const alts = await cards.locator(".alt").allInnerTexts();
  if (alts.length !== 11 || new Set(alts).size !== 11 || alts.some((a) => !a.startsWith("Instead of:") || a.length < 40)) throw new Error("each product needs its own alternatives line");
  const demos = await cards.getByRole("link", { name: /Live demo/ }).evaluateAll((as) => as.map((a) => a.href));
  if (demos.length !== 11 || demos.some((d) => !/^https?:\/\//.test(d))) throw new Error("a product has no demo link");
  // P10_SKIP_DEMOS=1 checks the links but does not call them (when only the site changed and the apps are not running).
  for (const d of process.env.P10_SKIP_DEMOS ? [] : demos) {
    const r = await page.request.get(d, { timeout: 60000 });
    if (r.status() !== 200) throw new Error(`demo ${d} returned ${r.status()}`);
  }
  for (const [slug, f] of Object.entries(facts.apps)) {
    const text = await page.locator("#products article", { has: page.locator(`a[href$=":${{ docudesk: 9801, helpdesk: 9802, teamboard: 9803, clientspace: 9804, bookflow: 9805, stockpilot: 9806, dataclean: 9807, invoiceflow: 9808, bugboard: 9809, formforge: 9810, outreachos: 9811 }[slug]}"]`) }).locator(".prod-facts").innerText();
    if (!text.startsWith(`${f.tables.length} tables · ${f.pages.length} screens · ${f.e2e + f.unit} automated tests`)) throw new Error(`${slug} facts: ${text}`);
  }
  await page.locator("#products").scrollIntoViewIfNeeded();
  await shot("products.png");
});

await step("case studies: 19 sections each, with tables, test counts, trade-offs and honest feedback/evidence", async () => {
  for (const slug of ["docudesk", "helpdesk", "teamboard", "outreachos"]) {
    await page.goto(`${base}/case-studies/${slug}`, { waitUntil: "networkidle" });
    const heads = (await page.locator(".cs-sec h2").allInnerTexts()).map((h) => h.replace(/^\d+\s*/, "").trim());
    if (JSON.stringify(heads) !== JSON.stringify(STAGES)) throw new Error(`${slug} sections: ${heads.join(" | ")}`);
    if ((await page.getByRole("navigation", { name: "Case study sections" }).locator("a").count()) !== STAGES.length) throw new Error(`${slug}: contents list`);
    const f = facts.apps[slug];
    if ((await page.locator(`${sec("Database design")} details.tbl`).count()) !== f.tables.length) throw new Error(`${slug}: table list`);
    await page.locator(sec("Testing")).getByText(String(f.e2e), { exact: true }).first().waitFor();
    await page.locator(sec("Testing")).getByText(String(f.unit), { exact: true }).first().waitFor();
    if ((await page.locator(`${sec("Challenges and debugging")} .bug`).count()) < 2) throw new Error(`${slug}: challenges`);
    const trades = page.locator(`${sec("Trade-offs")} .trade`);
    if ((await trades.count()) < 2) throw new Error(`${slug}: trade-offs`);
    for (const t of await trades.allInnerTexts()) if (!t.includes("Cost:")) throw new Error(`${slug}: a trade-off without its cost`);
    await page.locator(sec("Existing workflow limitations")).getByText("What people use today:").waitFor();
    const ev = page.locator(sec("Evidence of results"));
    await ev.getByText(`Covered by ${f.e2e} browser test steps and ${f.unit} unit tests`).waitFor();
    await ev.getByText("none yet — the product is not public").waitFor();
    const fb = page.locator(sec("User feedback"));
    await fb.getByText("No outside users yet.").waitFor();
    if ((await fb.getByRole("link", { name: /Give feedback/ }).getAttribute("href"))?.startsWith("mailto:indra.builds@gmail.com") !== true) throw new Error(`${slug}: feedback should fall back to the owner email`);
    if (await page.locator(".demo").count()) throw new Error(`${slug}: empty video player shown`);
  }
  await page.goto(`${base}/case-studies/docudesk`, { waitUntil: "networkidle" });
  await page.locator(`${sec("Database design")} details.tbl`).first().locator("summary").click();
  await shot("case-study.png");
  const missing = await page.request.get(`${base}/case-studies/nope`);
  if (missing.status() !== 404) throw new Error(`unknown case study returned ${missing.status()}`);
});

await step("capabilities list only what the code demonstrates", async () => {
  await page.goto(`${base}/#skills`, { waitUntil: "networkidle" });
  await page.locator("#skills details.more").evaluate((d) => { d.open = true; }); // evidence sits behind "Where each one is used"
  const caps = await page.locator("#skills .cap strong").allInnerTexts();
  if (caps.length < 10) throw new Error("too few capabilities");
  for (const banned of ["Tailwind CSS", "CI/CD", "Deployment"]) if (caps.includes(banned)) throw new Error(`${banned} is listed but not demonstrated yet`);
  if (!caps.includes("Continuous integration")) throw new Error("CI pipeline exists but is not listed");
  await page.locator("#skills").getByText("runs on GitHub once the repository is public").waitFor();
  if ((await page.locator("#skills .cap span").allInnerTexts()).some((e) => !e.trim())) throw new Error("a capability has no evidence");
  await page.getByText("Not listed yet on purpose").waitFor();
  for (const t of ["Positioning", "Development approach", "AI-assisted engineering", "Problem-solving philosophy", "Technology interests", "Professional goals"]) {
    await page.locator("#about h3", { hasText: t }).waitFor();
  }
});

await step("contact: owner email published, visitor must give theirs", async () => {
  await page.locator("#contact").getByRole("form", { name: "Contact form" }).waitFor();
  if (!(await page.locator("#contact").getByLabel("Your email").evaluate((e) => e.required))) throw new Error("visitor email not required");
  if ((await page.locator("#contact").getByRole("link", { name: "Email", exact: true }).getAttribute("href")) !== "mailto:indra.builds@gmail.com") throw new Error("Email link");
  await page.locator("#contact").getByRole("link", { name: "CV" }).waitFor();
  await page.locator("#feedback").getByRole("heading", { name: "Tried a demo? Tell me what was unclear." }).waitFor();
  await page.locator("#feedback").getByRole("link", { name: /Give feedback/ }).waitFor();
});

await step("CV page: one printable page from the same facts", async () => {
  await page.goto(`${base}/cv`, { waitUntil: "networkidle" });
  const cv = page.getByRole("article", { name: "Curriculum vitae" });
  await cv.getByRole("heading", { name: "Indra", exact: true }).waitFor();
  await cv.getByText("AI-Native Full-Stack Developer · Production Web Apps & AI Systems").waitFor(); // CV-only headline (owner wording)
  if ((await cv.locator(".cv-item").count()) !== 11) throw new Error("CV should list the 11 projects");
  // Every project card opens its own live demo in a new tab.
  const demoLinks = await cv.locator("a.cv-link").evaluateAll((as) => as.map((a) => ({ href: a.href, target: a.target })));
  // Scrolling the CV top to bottom lights up every item of the side menu in turn, including the short last ones.
  const lit = [];
  const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= fullHeight; y += 120) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(80);
    const now = (await page.locator('nav[aria-label="CV sections"] a[aria-current="true"]').innerText()).trim();
    if (lit.at(-1) !== now) lit.push(now);
  }
  if (lit.join(" > ") !== "Profile > Skills > Flagship projects > Other projects > Languages > Work with me") throw new Error(`CV menu while scrolling: ${lit.join(" > ")}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (demoLinks.length !== 11 || new Set(demoLinks.map((d) => d.href)).size !== 11 || demoLinks.some((d) => !/^https?:\/\//.test(d.href) || d.target !== "_blank")) throw new Error("each CV project should link to its own live demo");
  const flag = await cv.getByLabel("Flagship projects").locator(".cv-item strong").allInnerTexts();
  if (JSON.stringify(flag) !== JSON.stringify(["DocuDesk", "HelpDesk Lite", "TeamBoard", "OutreachOS"])) throw new Error(`flagships on CV: ${flag.join(", ")}`);
  if ((await cv.getByLabel("Other projects").locator(".cv-item").count()) !== 7) throw new Error("CV should list 7 other projects");
  if (await cv.getByText("Verified impact").count()) throw new Error("empty impact section shown");
  if (await cv.getByText("Experience", { exact: true }).count()) throw new Error("empty experience section shown");
  // Contact web addresses open in a new tab (GitHub always; the portfolio address once it is set).
  const contact = await cv.locator(".pro-contact a").evaluateAll((as) => as.map((a) => ({ href: a.getAttribute("href"), target: a.target })));
  if (!contact.some((c) => c.href?.includes("github.com")) || contact.some((c) => !c.href?.startsWith("mailto:") && c.target !== "_blank")) throw new Error(`CV contact links: ${JSON.stringify(contact)}`);
  // The CV downloads as the 1-page PDF and as Word (made by scripts/make-cv-files.mjs), served by this site.
  const pdfLink = page.getByRole("link", { name: "Download CV (PDF)" });
  await pdfLink.waitFor();
  for (const [name, type] of [["Download CV (PDF)", "application/pdf"], ["or Word (.docx)", "officedocument.wordprocessingml"]]) {
    const href = await page.getByRole("link", { name }).getAttribute("href");
    const r = await page.request.get(new URL(href, base).href);
    if (!r.ok() || !(r.headers()["content-type"] ?? "").includes(type) || (await r.body()).length < 5000) throw new Error(`${name}: ${r.status()} ${r.headers()["content-type"]}`);
  }
  await shot("cv.png");
  await page.emulateMedia({ media: "print" });
  if (await page.locator(".site-nav").isVisible()) throw new Error("navigation prints");
  if (await pdfLink.isVisible()) throw new Error("download button prints");
  await page.emulateMedia({ media: "screen" });
});

await step("phone: no sideways scrolling", async () => {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  watch(m);
  for (const u of ["/", "/case-studies/teamboard", "/cv"]) {
    await m.goto(`${base}${u}`, { waitUntil: "networkidle" });
    if (await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`sideways scroll on ${u}`);
  }
  await m.goto(base, { waitUntil: "networkidle" });
  await m.screenshot({ path: path.join(shots, "phone.png"), caret: "initial" });
  await m.context().close();
});

await step("no browser errors", async () => {
  if (errors.length) {
    console.log(errors.join("\n---\n"));
    throw new Error(errors.slice(0, 3).join(" | "));
  }
});
await browser.close();
