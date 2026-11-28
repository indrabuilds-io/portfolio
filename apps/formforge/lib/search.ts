import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Forms",
    sql: `select id::text as id, title as label, status as sub from ff_forms
      where workspace_id = $1 and (title ilike $2 or description ilike $2) order by updated_at desc limit 6`,
    href: (r) => `/app/f/${r.id}`,
  },
];
