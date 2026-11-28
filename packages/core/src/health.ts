import "server-only";
import { sql } from "./db.ts";

/** GET /api/health: is the app up and can it reach its database? For uptime checks. No data is returned. */
export function healthRoute(app: string) {
  return async function GET() {
    const started = Date.now();
    let db = "ok";
    try { await sql()`select 1`; } catch { db = "down"; }
    const body = { app, status: db === "ok" ? "ok" : "degraded", db, ms: Date.now() - started, time: new Date().toISOString() };
    return Response.json(body, { status: db === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  };
}
