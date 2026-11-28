// Writes README.md for every app and the repo root from lib/facts.json + the content in apps/home/lib.
// Run from the repo root after `node scripts/portfolio-facts.mjs`:  node scripts/readmes.mjs
// A unit test (apps/home/tests/readme.test.ts) fails when a README is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { products } from "../apps/home/lib/products.ts";
import { caseStudies } from "../apps/home/lib/case-studies.ts";
import { readmeNotes } from "../apps/home/lib/readme-notes.ts";
import { renderAppReadme, renderHomeReadme, renderRootReadme } from "../apps/home/lib/readme.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const facts = JSON.parse(readFileSync(path.join(root, "apps", "home", "lib", "facts.json"), "utf8"));
for (const p of products) {
  const md = renderAppReadme(p, facts.apps[p.slug], readmeNotes[p.slug], caseStudies.find((c) => c.slug === p.slug));
  writeFileSync(path.join(root, "apps", p.slug, "README.md"), md);
}
writeFileSync(path.join(root, "README.md"), renderRootReadme(products, facts));
writeFileSync(path.join(root, "apps", "home", "README.md"), renderHomeReadme(products, facts.totals));
// Each app's package.json version follows its latest changelog entry (checked by apps/home/tests/readme.test.ts).
for (const p of products) {
  const file = path.join(root, "apps", p.slug, "package.json");
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  const v = `${readmeNotes[p.slug].changelog[0].version}.0`;
  if (pkg.version !== v) { pkg.version = v; writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n"); }
}
console.log(`wrote ${products.length} app READMEs + site + root README; versions synced`);
