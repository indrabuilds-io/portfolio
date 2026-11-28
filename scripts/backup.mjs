// Backup / restore one database as a JSON file (logic + restore test in packages/core/src/backup.ts).
//   DATABASE_URL=postgres://… node scripts/backup.mjs backup  [file]     → writes backup-<date>.json
//   DATABASE_URL=postgres://… node scripts/backup.mjs restore <file>     → into an EMPTY database whose apps ran once
// Local dev database of an app (while its dev server runs): postgres://postgres:postgres@127.0.0.1:<app port + 1000>/postgres
import { readFileSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { backup, restore } from "../packages/core/src/backup.ts";

const [cmd, file] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url || !["backup", "restore"].includes(cmd ?? "") || (cmd === "restore" && !file)) {
  console.error("usage: DATABASE_URL=… node scripts/backup.mjs backup [file] | restore <file>");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
const q = (db) => (text, params = []) => db.unsafe(text, params);
try {
  if (cmd === "backup") {
    const b = await backup(q(sql));
    const out = file ?? `backup-${b.created_at.slice(0, 19).replace(/[:T]/g, "-")}.json`;
    writeFileSync(out, JSON.stringify(b));
    console.log(`backed up ${b.tables.length} tables, ${b.tables.reduce((n, t) => n + t.rows.length, 0)} rows → ${out}`);
  } else {
    const b = JSON.parse(readFileSync(file, "utf8"));
    const r = await sql.begin((tx) => restore(q(tx), b));
    console.log(`restored ${r.rows} rows into ${r.tables} tables`);
  }
} finally {
  await sql.end();
}
