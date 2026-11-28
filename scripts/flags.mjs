// Feature flags per app (G2). Apps read them within 30 seconds; unset flags use their default.
//   DATABASE_URL=postgres://… node scripts/flags.mjs <app>                    → list
//   DATABASE_URL=postgres://… node scripts/flags.mjs <app> <flag> on|off      → switch
//   DATABASE_URL=postgres://… node scripts/flags.mjs <app> <flag> default     → back to the default
// Known flags and their defaults: packages/core/src/usage-rules.ts (FLAGS).
import postgres from "postgres";
import { FLAGS, isFlagKey } from "../packages/core/src/usage-rules.ts";

const [app, key, value] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url || !app || (key && !isFlagKey(key)) || (key && !["on", "off", "default"].includes(value ?? ""))) {
  console.error(`usage: DATABASE_URL=… node scripts/flags.mjs <app> [<flag> on|off|default]\nflags: ${Object.keys(FLAGS).join(", ")}`);
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  if (key && value === "default") await sql`delete from core_flags where app = ${app} and key = ${key}`;
  else if (key) {
    await sql`insert into core_flags (app, key, enabled, note) values (${app}, ${key}, ${value === "on"}, 'set with scripts/flags.mjs')
      on conflict (app, key) do update set enabled = excluded.enabled, updated_at = now()`;
  }
  const set = new Map((await sql`select key, enabled, updated_at from core_flags where app = ${app}`).map((r) => [r.key, r]));
  for (const [k, f] of Object.entries(FLAGS)) {
    const r = set.get(k);
    console.log(`${k.padEnd(16)} ${(r ? (r.enabled ? "on" : "off") : `${f.fallback ? "on" : "off"} (default)`).padEnd(14)} ${f.note}`);
  }
} finally {
  await sql.end();
}
