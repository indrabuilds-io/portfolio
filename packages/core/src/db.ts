import "server-only";
import postgres from "postgres";

/**
 * One Postgres connection pool per app process.
 * Dev: a local PGlite server started by `npm run dev` (scripts/dev.mjs).
 * Live: the Supabase Postgres URL in DATABASE_URL.
 *
 * Rule: inside sql().begin(tx => …) use only `tx`. A query through sql() there waits for a free
 * connection, and the local dev pool has exactly one, so it freezes (seen in HelpDesk).
 */
type Sql = postgres.Sql<Record<string, unknown>>;
const g = globalThis as unknown as { __p10sql?: Sql };

export function sql(): Sql {
  if (!g.__p10sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Run the app with `npm run dev`.");
    const local = /@(localhost|127\.0\.0\.1)/.test(url);
    g.__p10sql = postgres(url, {
      // The local PGlite server runs one query at a time; one connection keeps transactions safe.
      max: local ? 1 : 5,
      prepare: false, // required by Supabase's transaction pooler
      idle_timeout: 20,
      onnotice: () => {},
    });
  }
  return g.__p10sql;
}

export type { Sql };
