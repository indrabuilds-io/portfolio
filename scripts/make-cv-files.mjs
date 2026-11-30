// Builds an upload-ready CV (PDF + DOCX + TXT) in a clean Apple style, from the portfolio's own data files.
// Run after changing apps/home/lib/profile.ts or products.ts: node scripts/make-cv-files.mjs [outDir] [previewDir]
// Default outDir = apps/home/public (served as /Indra-CV.pdf and /Indra-CV.docx on the CV page). Needs Google Chrome.
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [out = path.join(repo, "apps/home/public"), prev] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const lib = (f) => pathToFileURL(path.join(repo, "apps/home/lib", f)).href;
const { products } = await import(lib("products.ts"));
const { profile, cv, coreStack } = await import(lib("profile.ts"));
const facts = JSON.parse(readFileSync(path.join(repo, "apps/home/lib/facts.json"), "utf8"));

const site = "indrabuilds.com";
const url = (slug) => `${slug}.indrabuilds.com`;
const tests = facts.totals.e2e + facts.totals.unit;
const gh = profile.github.replace(/^https?:\/\//, "");
const li = profile.linkedin ? profile.linkedin.replace(/^https?:\/\/(www\.)?/, "") : "";
const repoShort = profile.repo.replace(/^https?:\/\//, "");
const caps = ["Full-Stack Development", "AI-Native Development", "Product Engineering", "AI Integrations", "Prompt Engineering", "RAG & AI Search", "SaaS Architecture", "Backend & APIs", "Database design", "Auth & security", "Automated testing", "CI/CD", "Accessible UI"];
const flag = products.filter((p) => p.featured);
const other = products.filter((p) => !p.featured);
const stats = [["11", "Live products"], [String(facts.totals.tables), "Database tables"], [`${tests}`, "Automated tests"], ["11/11", "Working demos"]];
// Owner wording (apps/home/lib/profile.ts): the tagline is the big line, the summary is the Profile paragraph.
const cut = cv.tagline.indexOf(" integrate");
const introA = cut > 0 ? cv.tagline.slice(0, cut) : cv.tagline;
const introB = cut > 0 ? cv.tagline.slice(cut + 1) : "";
const intro = cv.tagline;
const firstSentence = (s) => s.split(/(?<=\.)\s/)[0];
const appTests = (s) => facts.apps[s].e2e + facts.apps[s].unit;
// Each app's own iOS-style icon (apps/<app>/app/icon.svg, made by scripts/make-icons.mjs), embedded in the PDF.
const appIcon = (slug) => `data:image/svg+xml;base64,${readFileSync(path.join(repo, "apps", slug, "app/icon.svg")).toString("base64")}`;

// ---------- PDF ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const mark = `<svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true"><defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3b41"/><stop offset="1" stop-color="#0f0f12"/></linearGradient><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dcdce2"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#o)"/><path fill="url(#s)" d="M22.5 15.5H41.5V17.8C38.4 18 35.9 18.7 35.2 20.9V43.1C35.9 45.3 38.4 46 41.5 46.2V48.5H22.5V46.2C25.6 46 28.1 45.3 28.8 43.1V20.9C28.1 18.7 25.6 18 22.5 17.8Z"/></svg>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} — CV</title><style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;width:210mm;height:296mm;padding:13mm 15mm 8mm;font-family:"Segoe UI Variable Text","Segoe UI Variable Display","Segoe UI",-apple-system,"SF Pro Text",Helvetica,Arial,sans-serif;font-size:9.4pt;line-height:1.45;color:#1d1d1f;background:#fff;display:flex;flex-direction:column;overflow:hidden}
.disp{font-family:"Segoe UI Variable Display","Segoe UI",-apple-system,"SF Pro Display",sans-serif}
.top{display:flex;align-items:center;gap:14px;padding-bottom:12px;border-bottom:0.75px solid #d2d2d7}
.top>svg{flex:none}
.top h1{margin:0;font-size:27pt;font-weight:650;letter-spacing:-.025em;line-height:1}
.top .role{margin:6px 0 0;white-space:nowrap;font-size:10pt;color:#3a3a3c;font-weight:500}
.contact{margin-left:auto;text-align:right;font-size:8.2pt;color:#3a3a3c;line-height:1.6;white-space:nowrap}
a{color:inherit;text-decoration:none}
.contact b{color:#1d1d1f;font-weight:550}
.intro{margin:14px 0 8px;font-size:12pt;line-height:1.38;font-weight:500;letter-spacing:-.012em;color:#1d1d1f;max-width:168mm}
.intro span{color:#86868b}
.sum{margin:0;font-size:9.1pt;line-height:1.46;color:#3a3a3c}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0 0}
.stat{background:#f5f5f7;border-radius:14px;padding:7px 13px 6px}
.stat b{display:block;font-size:19pt;font-weight:650;letter-spacing:-.03em;line-height:1.05;color:#1d1d1f}
.stat span{font-size:8pt;color:#48484a}
h2{margin:14px 0 7px;font-size:8pt;font-weight:650;letter-spacing:.11em;text-transform:uppercase;color:#3a3a3c}
.pills{display:flex;flex-wrap:wrap;gap:5px}
.pill{border-radius:999px;padding:3px 10px;font-size:8.4pt;background:#f5f5f7;color:#1d1d1f}
.pill.k{background:#1d1d1f;color:#fff}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.card{border:0.75px solid #e5e5ea;border-radius:16px;padding:11px 14px 10px;display:flex;flex-direction:column;gap:5px}
.ch{display:flex;align-items:center;gap:9px}
.ic{width:30px;height:30px;border-radius:7px;flex:none;box-shadow:0 1px 2px rgb(0 0 0 / .12),0 3px 8px -2px rgb(0 0 0 / .14)}
.ch b{font-size:11pt;font-weight:620;letter-spacing:-.01em;display:block;line-height:1.15}
.ch small{font-size:7.9pt;color:#636366}
.card p{margin:0;color:#3a3a3c;font-size:8.8pt}
.sig{font-size:8.5pt;font-weight:550;color:#0066cc}
.cf{margin-top:auto;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.lnk{font-size:8.3pt;color:#0066cc;font-weight:500;white-space:nowrap}
.more{display:grid;grid-template-columns:1fr 1fr;gap:0 18px;margin-bottom:6px}
.m{display:flex;justify-content:space-between;align-items:baseline;padding:4px 0;border-bottom:0.75px solid #ececf0;gap:8px}
.m b{font-weight:580;font-size:9.2pt}.m span{color:#636366;font-size:8.3pt;margin-left:5px}
.m i{font-style:normal;color:#0066cc;font-size:8pt;white-space:nowrap}
.end{margin-top:auto;margin-bottom:0;background:linear-gradient(180deg,#2a2a2f,#121215);color:#fff;border-radius:18px;padding:15px 18px;display:flex;align-items:center;gap:16px}
.end h3{margin:0;font-size:12.5pt;font-weight:620;letter-spacing:-.01em}
.end p{margin:3px 0 0;color:#a1a1a6;font-size:8.7pt}
.mail{margin-left:auto;background:#fff;color:#1d1d1f;border-radius:999px;padding:7px 15px;font-weight:580;font-size:9pt;white-space:nowrap}
.foot{display:flex;justify-content:space-between;margin-top:8px;font-size:7.8pt;color:#86868b}
</style></head><body>
<header class="top">${mark}<div><h1 class="disp">${esc(profile.name)}</h1><p class="role">${esc(cv.headline)}</p></div>
<div class="contact"><b><a href="mailto:${esc(profile.email)}">${esc(profile.email)}</a></b><br><a href="https://${site}">${site}</a><br><a href="${esc(profile.github)}">${gh}</a>${li ? `<br><a href="${esc(profile.linkedin)}">${esc(li)}</a>` : ""}<br>India · Remote, any time zone · ${esc(cv.languages.join(", "))}</div></header>
<p class="intro disp">${esc(introA)} <span>${esc(introB)}</span></p>
<h2>Profile</h2>
<p class="sum">${esc(cv.summary)}</p>
<section class="stats">${stats.map(([n, l]) => `<div class="stat"><b class="disp">${n}</b><span>${l}</span></div>`).join("")}</section>
<h2>Skills</h2>
<div class="pills">${[...caps.slice(0, 7), ...coreStack, ...caps.slice(7)].map((s) => `<span class="pill k">${esc(s)}</span>`).join("")}</div>
<h2>Flagship products</h2>
<section class="cards">${flag.map((p) => `<div class="card"><div class="ch"><img class="ic" alt="" src="${appIcon(p.slug)}"><div><b class="disp">${esc(p.name)}</b><small>${esc(p.category)}</small></div></div>
<p>${esc(firstSentence(p.short))}</p><div class="cf"><span class="sig">✦ ${esc(p.signature.name)}</span><a class="lnk" href="https://${url(p.slug)}">${url(p.slug)}</a></div></div>`).join("")}</section>
<h2>More products</h2>
<section class="more">${other.map((p) => `<div class="m"><div><b>${esc(p.name)}</b><span>${esc(p.category)}</span></div><i><a href="https://${url(p.slug)}">${url(p.slug)}</a></i></div>`).join("")}<div class="m"><div><b>Source code</b><span>All 11</span></div><i><a href="${esc(profile.repo)}">${esc(repoShort)}</a></i></div></section>
<section class="end"><div><h3 class="disp">${esc(cv.workWithMe.title)}</h3><p>${esc(cv.workWithMe.text)}</p></div><a class="mail" href="mailto:${esc(profile.email)}">${esc(profile.email)}</a></section>
</body></html>`;
if (prev) writeFileSync(path.join(prev, "cv.html"), html);
const { chromium } = createRequire(path.join(repo, "package.json"))("playwright");
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
await page.setContent(html, { waitUntil: "load" });
await page.pdf({ path: path.join(out, "Indra-CV.pdf"), width: "210mm", height: "297mm", printBackground: true, preferCSSPageSize: true });
await page.emulateMedia({ media: "print" });
const overflow = await page.evaluate(() => document.body.scrollHeight - document.body.clientHeight);
const pdfPages = Number(/\/Count (\d+)/.exec(readFileSync(path.join(out, "Indra-CV.pdf"), "latin1"))?.[1]);
console.log("pdf pages:", pdfPages, pdfPages === 1 ? "" : "  <-- must be 1: tighten the layout");
if (prev) await page.screenshot({ path: path.join(prev, "preview.png") });
await browser.close();
console.log("overflow px:", overflow);

// ---------- DOCX (same words, simple clean layout that job sites read well) ----------
const d = createRequire(path.join(repo, "package.json"))("docx");
const { Document, Packer, Paragraph, TextRun, TabStopType, BorderStyle, ExternalHyperlink } = d;
const F = "Segoe UI";
const t = (text, o = {}) => new TextRun({ text, font: F, ...o });
const GREY = "3A3A3C", LIGHT = "636366", BLUE = "0066CC";
const TAB = 9638;
/** A clickable link (opens on click in Word, PDF viewers and job sites that keep links). */
const A = (text, link, o = {}) => new ExternalHyperlink({ link, children: [t(text, o)] });
const web = (host) => `https://${host}`;
const H = (text) => new Paragraph({ keepNext: true, spacing: { before: 170, after: 70 }, children: [t(text.toUpperCase(), { bold: true, size: 16, color: GREY, characterSpacing: 30 })] });
const P = (children, o = {}) => new Paragraph({ spacing: { after: 60 }, ...o, children });
const row = (a, b, c, link) => P([t(a, { bold: true, size: 19 }), t(`   ${b}`, { size: 17, color: LIGHT }), t("\t"), A(c, link, { size: 17, color: BLUE })], { spacing: { after: 50 }, tabStops: [{ type: TabStopType.RIGHT, position: TAB }] });
const dot = () => t("   ·   ", { size: 17, color: GREY });
const kids = [
  P([t(profile.name, { bold: true, size: 52 })], { spacing: { after: 40 } }),
  P([t(cv.headline, { size: 21, color: GREY })], { spacing: { after: 60 } }),
  P([A(profile.email, `mailto:${profile.email}`, { size: 17, color: GREY }), dot(), A(site, web(site), { size: 17, color: GREY }), dot(), A(gh, profile.github, { size: 17, color: GREY }),
    ...(li ? [dot(), A(li, profile.linkedin, { size: 17, color: GREY })] : []), dot(), t(`India · Remote, any time zone   ·   Languages: ${cv.languages.join(", ")}`, { size: 17, color: GREY })],
    { spacing: { after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "D2D2D7", space: 8 } } }),
  P([t(intro, { size: 24, bold: true })], { spacing: { after: 120 } }),
  H("Profile"),
  P([t(cv.summary, { size: 19, color: "3A3A3C" })], { spacing: { after: 120 } }),
  P([t(stats.map(([n, l]) => `${n} ${l.toLowerCase()}`).join("   ·   "), { bold: true, size: 19 })]),
  H("Skills"),
  P([t([...caps.slice(0, 7), ...coreStack, ...caps.slice(7)].join("  ·  "), { size: 19 })]),
  H("Flagship products"),
];
for (const p of flag) {
  kids.push(P([t(p.name, { bold: true, size: 22 }), t(`   ${p.category}`, { size: 17, color: LIGHT }), t("\t"), A(url(p.slug), web(url(p.slug)), { size: 17, color: BLUE })], { keepNext: true, spacing: { before: 60, after: 10 }, tabStops: [{ type: TabStopType.RIGHT, position: TAB }] }));
  kids.push(P([t(firstSentence(p.short), { size: 19, color: "3A3A3C" })], { keepNext: true, spacing: { after: 20 } }));
  kids.push(P([t(`✦ ${p.signature.name}`, { size: 18, bold: true, color: BLUE }), t(`   ·   ${appTests(p.slug)} tests`, { size: 17, color: LIGHT })], { spacing: { after: 40 } }));
}
kids.push(H("More products"));
for (const p of other) kids.push(row(p.name, p.category, url(p.slug), web(url(p.slug))));
kids.push(row("Source code", "All 11", repoShort, profile.repo));
kids.push(H(cv.workWithMe.title), P([t(`${cv.workWithMe.text}  `, { size: 19 }), A(profile.email, `mailto:${profile.email}`, { bold: true, size: 19 })]));
const doc = new Document({
  creator: profile.name, title: `${profile.name} CV`,
  styles: { default: { document: { run: { font: F, size: 19 } } } },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 850, bottom: 700, left: 1134, right: 1134 } } }, children: kids }],
});
writeFileSync(path.join(out, "Indra-CV.docx"), await Packer.toBuffer(doc));

// ---------- TXT ----------
const L = [profile.name, cv.headline, [profile.email, site, gh, li, "India · Remote, any time zone"].filter(Boolean).join(" | "), "", intro, "", "PROFILE", cv.summary, "", stats.map(([n, l]) => `${n} ${l.toLowerCase()}`).join(" · "), "",
  "SKILLS", coreStack.join(", "), caps.join(", "), "", "FLAGSHIP PRODUCTS",
  ...flag.flatMap((p) => [`${p.name} (${p.category}) — ${url(p.slug)}`, firstSentence(p.short), `Signature: ${p.signature.name} · ${appTests(p.slug)} tests`, ""]),
  "MORE PRODUCTS", ...other.map((p) => `${p.name} (${p.category}) — ${url(p.slug)}`), `Source code — ${repoShort}`, "",
  cv.workWithMe.title.toUpperCase(), cv.workWithMe.text, profile.email, "", "LANGUAGES", cv.languages.join(", ")];
if (process.argv[2]) writeFileSync(path.join(out, "Indra-CV.txt"), L.join("\r\n") + "\r\n"); // the site serves only PDF + Word
console.log("done", out);
