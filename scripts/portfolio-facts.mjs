// Writes apps/home/lib/facts.json: tables, pages, API routes and test counts read from each app's code.
// Run from the repo root: node scripts/portfolio-facts.mjs   (Node 22.6+ strips the TypeScript types on import)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countSteps, countUnit, parseActions, parseTables, routeOf } from "../apps/home/lib/facts-parse.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLUGS = ["docudesk", "helpdesk", "teamboard", "clientspace", "bookflow", "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos"];
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const files = (dir, re) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).filter((f) => re.test(f)) : []);

const apps = {};
for (const slug of SLUGS) {
  const dir = path.join(root, "apps", slug);
  const code = [...files(path.join(dir, "app"), /\.tsx?$/).map((f) => path.join(dir, "app", f)), ...files(path.join(dir, "lib"), /\.ts$/).map((f) => path.join(dir, "lib", f)),
    ...files(path.join(dir, "components"), /\.tsx?$/).map((f) => path.join(dir, "components", f))];
  const tests = files(path.join(dir, "tests"), /\.test\.ts$/).map((f) => read(path.join(dir, "tests", f)));
  apps[slug] = {
    tables: parseTables(read(path.join(dir, "lib", "schema.ts"))),
    pages: files(path.join(dir, "app"), /(^|[\\/])page\.tsx$/).map((f) => routeOf(`app/${f}`)).filter((r) => !r.startsWith("/api")).sort(),
    api: files(path.join(dir, "app", "api"), /(^|[\\/])route\.ts$/).map((f) => routeOf(`app/api/${f}`)).sort(),
    actions: parseActions(read(path.join(dir, "app", "actions.ts"))),
    e2e: countSteps(read(path.join(dir, "tests", "e2e.mjs"))),
    unit: countUnit(tests),
    unitFiles: tests.length,
    lines: code.reduce((a, f) => a + read(f).split("\n").length, 0),
  };
}
const totals = Object.values(apps).reduce((t, a) => ({
  tables: t.tables + a.tables.length, pages: t.pages + a.pages.length, api: t.api + a.api.length, e2e: t.e2e + a.e2e, unit: t.unit + a.unit, lines: t.lines + a.lines,
}), { tables: 0, pages: 0, api: 0, e2e: 0, unit: 0, lines: 0 });
const out = path.join(root, "apps", "home", "lib", "facts.json");
writeFileSync(out, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), totals, apps }, null, 1) + "\n");
console.log("facts.json:", JSON.stringify(totals));
