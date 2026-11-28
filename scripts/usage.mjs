// Anonymous usage report for one app (G2): which features and screens are used, last N days. No personal data is stored.
//   DATABASE_URL=postgres://… node scripts/usage.mjs <app> [days]
// Local dev database of an app (while its dev server runs): postgres://postgres:postgres@127.0.0.1:<app port + 1000>/postgres
import postgres from "postgres";

const [app, daysArg] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
const days = Number(daysArg ?? 30);
if (!url || !app || !Number.isInteger(days) || days < 1 || days > 365) {
  console.error("usage: DATABASE_URL=… node scripts/usage.mjs <app> [days 1-365]");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const rows = await sql`select name, path, count(*)::int as n from core_events
    where app = ${app} and created_at > now() - make_interval(days => ${days})
    group by name, path order by name, n desc`;
  if (!rows.length) console.log(`No events for "${app}" in the last ${days} days.`);
  const byName = new Map();
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  for (const [name, list] of byName) {
    console.log(`\n${name}  (${list.reduce((s, r) => s + r.n, 0)})`);
    for (const r of list.slice(0, 15)) console.log(`  ${String(r.n).padStart(6)}  ${r.path || "-"}`);
  }
} finally {
  await sql.end();
}
