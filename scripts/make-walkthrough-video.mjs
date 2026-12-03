// Records a captioned walkthrough video of the LIVE portfolio: the home page, then each chosen app
// (landing page → Try the live demo → its main screens). A soft on-screen cursor and caption pill are drawn
// into the page, because a recorded browser shows neither the real mouse nor any narration.
// Usage: node scripts/make-walkthrough-video.mjs [outFile.webm] [app ...]
//   default apps: the 4 flagships; default out: <home>/Downloads/Indra-portfolio-walkthrough.webm
import { chromium } from "playwright";
import { copyFileSync, existsSync, mkdtempSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ACTIONS, PRODUCTS, TOUR_STEPS } from "./walkthrough-steps.mjs";

const args = process.argv.slice(2);
const out = args[0]?.endsWith(".webm") ? args.shift() : path.join(os.homedir(), "Downloads", "Indra-portfolio-walkthrough.webm");
const apps = args.length ? args : ["docudesk", "helpdesk", "teamboard", "outreachos"];
const HOME = process.env.WALK_HOME ?? "https://indrabuilds.com";
const appUrl = (slug) => (process.env.WALK_APP ?? "https://{app}.indrabuilds.com").replace("{app}", slug);

const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);

// WALK_PLAIN=1: no captions, no home page; prints "MARKS <start> <end>" (seconds into the raw video) so the
// caller can cut the app part out and fit it to a voice-over (scripts/make-app-video.mjs).
const PLAIN = process.env.WALK_PLAIN === "1";
const W = 1920, H = 1080;
const videoDir = mkdtempSync(path.join(os.tmpdir(), "walk-"));
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: "light", recordVideo: { dir: videoDir, size: { width: W, height: H } } });

// Cursor + caption overlay, added to every page the tour opens.
await ctx.addInitScript(() => {
  const add = () => {
    if (document.getElementById("__walk")) return;
    const s = document.createElement("style");
    s.textContent = `
      .demo-bar{display:none!important}
      #__cur{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        background:rgba(20,20,22,.28);border:2px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.25);
        z-index:2147483647;pointer-events:none;transition:transform .12s ease}
      #__cur.down{transform:scale(.7);background:rgba(10,132,255,.55)}
      #__walk{position:fixed;left:50%;bottom:44px;transform:translate(-50%,16px);opacity:0;max-width:1180px;
        padding:18px 30px;border-radius:22px;background:rgba(28,28,30,.82);color:#fff;text-align:center;
        backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 12px 40px rgba(0,0,0,.28);
        font:500 22px/1.4 -apple-system,"Segoe UI",Inter,system-ui,sans-serif;z-index:2147483646;pointer-events:none;
        transition:opacity .45s ease,transform .45s ease}
      #__walk.on{opacity:1;transform:translate(-50%,0)}
      #__walk b{display:block;font-size:30px;font-weight:650;letter-spacing:-.01em;margin-bottom:2px}
      #__walk span{color:rgba(255,255,255,.78)}`;
    document.documentElement.appendChild(s);
    const cap = document.createElement("div");
    cap.id = "__walk";
    const cur = document.createElement("div");
    cur.id = "__cur";
    const last = JSON.parse(sessionStorage.getItem("__cur") || "[960,540]");
    cur.style.left = last[0] + "px";
    cur.style.top = last[1] + "px";
    document.documentElement.append(cap, cur);
    addEventListener("mousemove", (e) => { cur.style.left = e.clientX + "px"; cur.style.top = e.clientY + "px"; sessionStorage.setItem("__cur", JSON.stringify([e.clientX, e.clientY])); }, true);
    addEventListener("mousedown", () => cur.classList.add("down"), true);
    addEventListener("mouseup", () => cur.classList.remove("down"), true);
  };
  window.__cap = (title, sub) => {
    add();
    const el = document.getElementById("__walk");
    if (!title) { el.classList.remove("on"); return; }
    el.innerHTML = "";
    const b = document.createElement("b"); b.textContent = title;
    el.append(b);
    if (sub) { const s = document.createElement("span"); s.textContent = sub; el.append(s); }
    requestAnimationFrame(() => el.classList.add("on"));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
});

const page = await ctx.newPage();
const t0 = Date.now();
const marks = [];
// WALK_PACE (default 1) shortens or lengthens every pause and scroll, e.g. 0.65 to fit a short voice-over.
const PACE = Number(process.env.WALK_PACE ?? 1);
const wait = (ms) => page.waitForTimeout(ms * PACE);
const cap = (title, sub) => PLAIN ? Promise.resolve() : page.evaluate(([t, s]) => window.__cap?.(t, s), [title, sub]).catch(() => {});
let mouse = [W / 2, H / 2];
async function moveTo(x, y, steps = 35) { await page.mouse.move(x, y, { steps }); mouse = [x, y]; }

async function settle() {
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  const skip = page.getByRole("button", { name: "Skip for now" });
  if (await skip.count()) { await skip.click(); await skip.waitFor({ state: "detached" }).catch(() => {}); await page.waitForLoadState("networkidle").catch(() => {}); }
  await wait(700);
}

// Slow, even scroll of whatever sits under (x, y): works for the page and for app scroll panes.
async function scroll(px, ms, x = W * 0.6, y = H * 0.55) {
  await moveTo(x, y, 20);
  const steps = Math.max(1, Math.round((ms * PACE) / 30));
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px / steps); await page.waitForTimeout(30); }
}

async function click(locator) {
  const el = locator.first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox();
  if (!box) return false;
  await moveTo(box.x + box.width / 2, box.y + box.height / 2);
  await wait(350);
  await el.click();
  return true;
}

async function heading() {
  return ((await page.locator("main h1, h1").first().textContent({ timeout: 4000 }).catch(() => "")) ?? "").trim();
}

// ---- 1. Home page
if (!PLAIN) {
await page.goto(HOME, { waitUntil: "domcontentloaded" });
await settle();
await moveTo(W * 0.62, H * 0.5, 10);
await cap("Indra — AI-native full-stack developer", "11 live web apps on one domain · indrabuilds.com");
await wait(4500);
await cap();
await scroll(1100, 3500);
await wait(2600);
await cap("Every product is a real, working app", "Open any of them and try a private demo — no sign-up");
await scroll(1100, 3500);
await wait(3000);
await cap();
await scroll(1400, 4500);
await wait(2500);
}

// ---- 2. Each app
const products = PRODUCTS;
for (const slug of apps) {
  const p = products[slug];
  if (!p) { console.log("skip unknown app", slug); continue; }
  const base = appUrl(slug);
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await settle();
  if (!marks.length) marks.push((Date.now() - t0) / 1000);
  await cap(p.name, p.short);
  await moveTo(W * 0.55, H * 0.45, 15);
  await wait(4500);
  await scroll(900, 3000);
  await wait(1500);
  await scroll(-900, 1500);
  await cap();
  await wait(400);
  const ok = await click(page.getByRole("button", { name: /Try the live demo/ }));
  if (!ok) { console.log("no demo button on", slug); continue; }
  await page.waitForURL(/\/app(\/|$|\?)/, { timeout: 120000 });
  await settle();
  await cap(p.signature.name, p.signature.text);
  await wait(4500);
  await scroll(500, 2000);
  await wait(1200);
  for (const step of TOUR_STEPS[slug] ?? []) {
    const link = step.startsWith("first:") ? page.locator(`a[href^="${step.slice(6)}"]:not([href$="/new"])`) : page.locator(`a[href="${step}"]`);
    await cap();
    const clicked = (await link.count()) && (await link.first().isVisible()) ? await click(link) : false;
    if (!clicked) {
      if (step.startsWith("first:")) continue;
      await page.goto(base + step, { waitUntil: "domcontentloaded" });
    }
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await settle();
    await cap(p.name, await heading());
    await wait(3200);
    const action = ACTIONS[slug]?.[step];
    if (action) {
      const btn = page.getByRole("button", { name: action });
      if (await click((await btn.count()) ? btn : page.getByText(action, { exact: true }))) {
        await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
        await wait(5500);
      }
    }
    await scroll(600, 2200);
    await wait(1400);
  }
  await cap();
  console.log("recorded", slug);
}

// ---- 3. Close on the home page
if (PLAIN) {
  await wait(1500);
  marks.push((Date.now() - t0) / 1000);
  console.log("MARKS", ...marks);
} else {
  await page.goto(HOME, { waitUntil: "domcontentloaded" });
  await settle();
  await cap("See all 11 apps live", "indrabuilds.com — built by Indra");
  await wait(5000);
}

const video = page.video();
await ctx.close();
await browser.close();
const file = await video.path();
copyFileSync(file, out);
console.log("saved", out);
