// U6 QA: for each page, at 3 widths x 2 themes → axe (WCAG 2.1 A/AA), sideways-scroll check,
// keyboard focus-ring check, reduced-motion check, and a screenshot.
// Usage: node scripts/qa.mjs <baseUrl> [--demo] /path1 /path2 ...
//   --demo  first clicks "Try the live demo" so /app pages can be checked.
// Env: QA_ONLY=390-light (one combo), QA_SHOTS=0 (skip screenshots).
// Output: .shots/qa/<port>/*.png and a summary; exit code 1 when anything fails.
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const base = args[0] ?? "http://localhost:9800";
const demo = args.includes("--demo");
const paths = args.slice(1).filter((a) => a.startsWith("/"));
if (!paths.length) paths.push("/");
const port = new URL(base).port;
const out = path.join(root, ".shots", "qa", port);
mkdirSync(out, { recursive: true });
const axeSrc = readFileSync(path.join(root, "node_modules", "axe-core", "axe.min.js"), "utf8");

const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

const widths = [
  ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ["768", { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true }],
  ["1440", { viewport: { width: 1440, height: 900 } }],
];
const combos = widths.flatMap(([w, o]) => ["light", "dark"].map((t) => [`${w}-${t}`, o, t]))
  .filter(([k]) => !process.env.QA_ONLY || k === process.env.QA_ONLY);

const problems = [];
const note = (where, what) => { problems.push(`${where}: ${what}`); console.log(`  ✗ ${what}`); };

for (const [combo, opts, theme] of combos) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: "no-preference" });
  await ctx.addCookies([{ name: "theme", value: theme, domain: new URL(base).hostname, path: "/" }]);
  const page = await ctx.newPage();
  if (demo) {
    await page.goto(base);
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
  }
  for (const p of paths) {
    const where = `${p} @${combo}`;
    console.log(`• ${where}`);
    const res = await page.goto(`${base}${p}`, { waitUntil: "networkidle", timeout: 90000 });
    if (!res || res.status() >= 400) note(where, `HTTP ${res?.status()}`);
    await page.waitForTimeout(1200);

    // 1) sideways scroll on the page itself (a table inside its own scroll box is fine)
    const wide = await page.evaluate(() => {
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (over <= 1) return null;
      const vw = document.documentElement.clientWidth;
      const culprits = [...document.querySelectorAll("body *")].filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.right <= vw + 1 || r.width === 0) return false;
        for (let a = el.parentElement; a; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && a !== document.body && a !== document.documentElement) return false;
        }
        return true;
      }).slice(0, 4).map((el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""} (right ${Math.round(el.getBoundingClientRect().right)})`);
      return `${over}px sideways scroll — ${culprits.join(", ")}`;
    });
    if (wide) note(where, wide);

    // 2) axe WCAG 2.1 A + AA
    await page.addScriptTag({ content: axeSrc });
    const axe = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
      return r.violations.map((v) => `${v.id} (${v.impact}) ×${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    });
    for (const v of axe) note(where, `axe ${v}`);

    // 3) keyboard: first 25 Tab stops must show a visible focus ring
    if (combo.endsWith("light")) {
      await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
      await page.mouse.click(1, 1).catch(() => {});
      const missing = [];
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(250); // focus rings fade in (0.2 s); judge what a person sees
        const f = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const s = getComputedStyle(el);
          const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
          const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName).trim().slice(0, 30);
          return { ring, label: `${el.tagName.toLowerCase()} "${label}"${ring ? "" : ` [outline ${s.outlineStyle} ${s.outlineWidth}, shadow ${s.boxShadow.slice(0, 40)}]`}` };
        });
        if (!f) break;
        if (!f.ring) missing.push(f.label);
      }
      if (missing.length) note(where, `no focus ring on ${missing.length} stop(s): ${[...new Set(missing)].slice(0, 4).join(", ")}`);
    }

    if (process.env.QA_SHOTS !== "0") {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(out, `${p.replace(/\W+/g, "_") || "_"}-${combo}.png`), caret: "initial" });
    }
  }
  await ctx.close();
}

// 4) reduced motion: with "reduce", no element may keep a running animation/transition longer than 0.05s
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  if (demo) {
    await page.goto(base);
    await page.getByRole("button", { name: /Try the live demo/ }).first().click();
    await page.waitForURL(/\/app/, { timeout: 90000 });
  }
  for (const p of paths) {
    await page.goto(`${base}${p}`, { waitUntil: "networkidle", timeout: 90000 });
    const moving = await page.evaluate(() => [...document.querySelectorAll("*")].filter((el) => {
      const s = getComputedStyle(el);
      const secs = (v) => Math.max(0, ...v.split(",").map((x) => parseFloat(x) * (x.includes("ms") ? 0.001 : 1)));
      return (s.animationName !== "none" && secs(s.animationDuration) > 0.05 && s.animationIterationCount === "infinite");
    }).slice(0, 4).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`));
    if (moving.length) note(`${p} @reduced-motion`, `endless animation still runs: ${moving.join(", ")}`);
  }
  await ctx.close();
}

await browser.close();
writeFileSync(path.join(out, "summary.txt"), problems.join("\n") + "\n");
console.log(problems.length ? `\n✗ ${problems.length} problem(s) → ${path.join(out, "summary.txt")}` : "\n✓ all checks passed");
process.exit(problems.length ? 1 : 0);
