// Starts a production deployment from GitHub main for each given app (or all) and waits for the results.
// Usage: node scripts/vercel-deploy.mjs [app ...]
import { vercel } from "./vercel-api.mjs";
import { APPS, projectName } from "./vercel-setup-names.mjs";

const apps = process.argv.slice(2).length ? process.argv.slice(2) : APPS;
const started = [];
for (const app of apps) {
  const p = await vercel("GET", `/v9/projects/${projectName(app)}`);
  const d = await vercel("POST", "/v13/deployments", {
    name: p.name, project: p.id, target: "production", gitSource: { type: "github", repoId: p.link.repoId, ref: "main" },
  });
  started.push({ app, id: d.id, t0: Date.now() });
  console.log(`… ${app}: started`);
}
let failed = 0;
for (const s of started) {
  let d;
  for (;;) {
    d = await vercel("GET", `/v13/deployments/${s.id}`);
    if (["READY", "ERROR", "CANCELED"].includes(d.readyState)) break;
    if (Date.now() - s.t0 > 60 * 60_000) break;
    await new Promise((r) => setTimeout(r, 20_000));
  }
  if (d.readyState === "READY") console.log(`✓ ${s.app}: ready https://${d.url}`);
  else {
    failed++;
    console.log(`✗ ${s.app}: ${d.readyState} ${d.errorMessage ?? ""}  https://vercel.com/indrabuilds-io/${projectName(s.app)}/${s.id.replace("dpl_", "")}`);
  }
}
process.exitCode = failed ? 1 : 0;
