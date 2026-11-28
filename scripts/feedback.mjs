// Read in-app feedback sent from the Help pages (G2b), newest first.
//   DATABASE_URL=postgres://… node scripts/feedback.mjs [app] [limit]
// Demo feedback has no user or workspace; feedback from real accounts is deleted with the account.
import postgres from "postgres";

const [app, limitArg] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
const limit = Number(limitArg ?? 50);
if (!url || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
  console.error("usage: DATABASE_URL=… node scripts/feedback.mjs [app] [limit 1-1000]");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const rows = await sql`select app, kind, page, message, user_id is null as demo, created_at from core_feedback
    where (${app ?? null}::text is null or app = ${app ?? null}) order by created_at desc limit ${limit}`;
  if (!rows.length) console.log("No feedback yet.");
  for (const r of rows) {
    console.log(`\n${r.created_at.toISOString().slice(0, 16).replace("T", " ")}  ${r.app}  ${r.kind}${r.demo ? "  (demo, anonymous)" : ""}  ${r.page || ""}`);
    console.log(`  ${r.message.replace(/\n/g, "\n  ")}`);
  }
} finally {
  await sql.end();
}
