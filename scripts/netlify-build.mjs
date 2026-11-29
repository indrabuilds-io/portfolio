// Starts a production build on Netlify for the given apps and waits for each result.
// Each successful production deploy costs 15 Netlify credits (free plan: 300 a month); failed ones are free.
// Usage: node scripts/netlify-build.mjs home docudesk ...
import { netlify } from "./netlify-api.mjs";

const PREFIX = "indrabuilds";
const apps = process.argv.slice(2);
if (!apps.length) {
  console.error("usage: node scripts/netlify-build.mjs <app> [app...]");
  process.exit(1);
}
const sites = await netlify("GET", "/sites?per_page=100");
let failed = 0;
for (const app of apps) {
  const name = app === "home" ? PREFIX : `${PREFIX}-${app}`;
  const site = sites.find((s) => s.name === name);
  if (!site) {
    console.log(`✗ ${app}: no site ${name}`);
    failed++;
    continue;
  }
  const build = await netlify("POST", `/sites/${site.id}/builds`, { clear_cache: false });
  const started = Date.now();
  let d;
  for (;;) {
    await new Promise((r) => setTimeout(r, 15_000));
    d = await netlify("GET", `/deploys/${build.deploy_id}`);
    if (["ready", "error"].includes(d.state)) break;
    if (Date.now() - started > 25 * 60_000) break;
  }
  const mins = ((Date.now() - started) / 60_000).toFixed(1);
  if (d.state === "ready") console.log(`✓ ${app}: live at https://${name}.netlify.app  (${mins} min)`);
  else {
    failed++;
    console.log(`✗ ${app}: ${d.state} after ${mins} min - ${d.error_message ?? "no message"}`);
    console.log(`  log: https://app.netlify.com/sites/${name}/deploys/${d.id}`);
  }
}
process.exitCode = failed ? 1 : 0;
