// Performance budget for a running app: server response time and the JavaScript each public page loads.
// Usage: node scripts/perf-budget.mjs <baseUrl> [--report]   (CI runs it on the production build; --report never fails)
const [base, flag] = process.argv.slice(2);
if (!base) { console.error("usage: node scripts/perf-budget.mjs <baseUrl> [--report]"); process.exit(1); }
import { gzipSync } from "node:zlib";
// Per page: server response time, and JavaScript size gzipped (what browsers download). Measured on `next start`:
// DocuDesk 2026-11-25 = ~576 KB raw in 9 files.
const BUDGET = { responseMs: 1500, jsKb: 250 };
const PAGES = ["/", "/login"];
let over = 0;
for (const page of PAGES) {
  const t0 = performance.now();
  const res = await fetch(base + page);
  const html = await res.text();
  const ms = Math.round(performance.now() - t0);
  const scripts = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => m[1]))];
  let bytes = 0;
  for (const src of scripts) bytes += gzipSync(Buffer.from(await (await fetch(new URL(src, base))).arrayBuffer())).byteLength;
  const kb = Math.round(bytes / 1024);
  const bad = ms > BUDGET.responseMs || kb > BUDGET.jsKb;
  if (bad) over++;
  console.log(`${bad ? "✗" : "✓"} ${page.padEnd(8)} ${String(res.status).padEnd(4)} ${String(ms).padStart(5)} ms (budget ${BUDGET.responseMs})  ${String(kb).padStart(5)} KB JS gzipped in ${scripts.length} files (budget ${BUDGET.jsKb})`);
}
if (over && flag !== "--report") process.exitCode = 1;
