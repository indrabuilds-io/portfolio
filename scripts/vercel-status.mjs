// Shows the latest production deployment of each portfolio project on Vercel.
// Usage: node scripts/vercel-status.mjs [--wait]   (--wait: keep checking until none are building)
import { vercel } from "./vercel-api.mjs";
import { APPS, projectName } from "./vercel-setup-names.mjs";

const wait = process.argv.includes("--wait");
for (;;) {
  const rows = [];
  for (const app of APPS) {
    const p = await vercel("GET", `/v9/projects/${projectName(app)}`).catch(() => null);
    if (!p) {
      rows.push({ app, state: "NO PROJECT" });
      continue;
    }
    const { deployments } = await vercel("GET", `/v6/deployments?projectId=${p.id}&limit=1`);
    const d = deployments[0];
    rows.push({ app, state: d ? d.state ?? d.readyState : "none", url: d ? `https://${d.url}` : "", id: d?.uid });
  }
  const busy = rows.filter((r) => ["QUEUED", "BUILDING", "INITIALIZING"].includes(r.state)).length;
  if (!wait || busy === 0) {
    for (const r of rows) console.log(`${r.state === "READY" ? "✓" : r.state === "ERROR" ? "✗" : "…"} ${r.app.padEnd(12)} ${r.state.padEnd(10)} ${r.url}`);
    break;
  }
  await new Promise((res) => setTimeout(res, 30_000));
}
