// Checks the live Supabase values in .env.live without printing them.
// Usage: node scripts/check-live.mjs
import { readFileSync } from "node:fs";
import postgres from "postgres";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.live", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

if (env.DB_PASSWORD) {
  env.DATABASE_URL = env.DATABASE_URL.replace("[YOUR-PASSWORD]", encodeURIComponent(env.DB_PASSWORD));
}

let ok = true;
try {
  const sql = postgres(env.DATABASE_URL, { prepare: false, max: 1, connect_timeout: 15 });
  const [r] = await sql`select version() as v, current_database() as db`;
  console.log("✓ database:", r.db, "-", String(r.v).split(" ").slice(0, 2).join(" "));
  await sql.end();
} catch (e) {
  ok = false;
  console.log("✗ database:", e.message);
}

try {
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/bucket`, {
    headers: { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY },
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) console.log("✓ storage: key works,", body.length, "buckets so far");
  else {
    ok = false;
    console.log("✗ storage:", res.status, body.message ?? body.error ?? "");
  }
} catch (e) {
  ok = false;
  console.log("✗ storage:", e.message);
}
process.exit(ok ? 0 : 1);
