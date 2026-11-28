import { readFileSync, writeFileSync } from "node:fs";
const f = "F:/app saas/portfolio10/scripts/qa.mjs";
let s = readFileSync(f, "utf8");
const rep = (a, b) => { if (!s.includes(a)) throw new Error("missing: " + a.slice(0, 60)); s = s.replace(a, b); };
rep(`  const shape = (p) => p.split("/").map((s) => (/\d|^[0-9a-f-]{16,}$/i.test(s) && s.length > 0 ? ":id" : s)).join("/");\n`, "");
rep(`if (args.includes("--crawl")) {`, `const shape = (p) => p.split("/").map((s) => (/\d|^[0-9a-f-]{16,}$/i.test(s) && s.length > 0 ? ":id" : s)).join("/");
const linksOn = (page) => page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => new URL(a.href, location.href))
  .filter((u) => u.origin === location.origin && u.pathname.startsWith("/app/") && !/\/(api|export|download|logout)\b|\.\w{2,4}$/.test(u.pathname))
  .map((u) => u.pathname));
// Each demo click makes its own private workspace, so a detail page is stored as {route shape, page it is linked from}
// and found again inside every session.
const details = [];
if (args.includes("--crawl")) {`);
rep(`    const hrefs = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => new URL(a.href, location.href))
      .filter((u) => u.origin === location.origin && u.pathname.startsWith("/app/") && !/\/(api|export|download|logout)\b|\.\w{2,4}$/.test(u.pathname))
      .map((u) => u.pathname));`, `    const hrefs = await linksOn(page);`);
rep(`{ seen.add(s); extra.push(h); queue.push(h); }`, `{ seen.add(s); extra.push(h); queue.push(h); details.push({ shape: s, from: shape(p) }); }`);
rep(`  paths.push(...extra);\n`, ``);
rep(`  for (const p of paths) {
    const where = \`\${p} @\${combo}\`;
    console.log(\`• \${where}\`);
    const res = await page.goto(\`\${base}\${p}\`, { waitUntil: "networkidle", timeout: 90000 });`, `  const actual = new Map(paths.map((p) => [shape(p), p]));
  for (const d of details) {
    const from = actual.get(d.from);
    if (!from) continue;
    await page.goto(\`\${base}\${from}\`, { waitUntil: "networkidle", timeout: 90000 }).catch(() => {});
    const hit = (await linksOn(page)).find((h) => shape(h) === d.shape);
    if (hit) actual.set(d.shape, hit); else note(\`\${d.shape} @\${combo}\`, \`no link found on \${from}\`);
  }
  for (const p of [...paths, ...details.map((d) => actual.get(d.shape)).filter(Boolean)]) {
    const where = \`\${shape(p)} @\${combo}\`;
    console.log(\`• \${where}\`);
    const res = await page.goto(\`\${base}\${p}\`, { waitUntil: "networkidle", timeout: 90000 });`);
writeFileSync(f, s);
console.log("patched");
