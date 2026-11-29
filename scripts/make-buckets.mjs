// Creates the private Supabase storage buckets the apps use. Safe to run again.
// Usage: node scripts/make-buckets.mjs   (reads .env.live, prints no secrets)
import { readFileSync } from "node:fs";

const BUCKETS = ["bugboard", "clientspace", "docudesk", "formforge", "helpdesk", "teamboard"];
const env = Object.fromEntries(
  readFileSync(new URL("../.env.live", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const headers = {
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  "Content-Type": "application/json",
};
let failed = 0;
for (const id of BUCKETS) {
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers,
    body: JSON.stringify({ id, name: id, public: false, file_size_limit: 26214400 }),
  });
  const body = await res.json().catch(() => ({}));
  const exists = /already exists/i.test(body.message ?? "") || body.statusCode === "409";
  if (res.ok || exists) console.log(`✓ ${id}${exists ? " (already there)" : ""}`);
  else {
    failed++;
    console.log(`✗ ${id}: ${res.status} ${body.message ?? ""}`);
  }
}
const list = await (await fetch(`${env.SUPABASE_URL}/storage/v1/bucket`, { headers })).json();
console.log("buckets:", list.map((b) => `${b.id}${b.public ? " PUBLIC!" : " private"}`).join(", "));
process.exitCode = failed ? 1 : 0;
