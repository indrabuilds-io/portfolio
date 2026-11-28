import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Datasets",
    sql: `select id::text as id, name as label, coalesce(file_name, '') as sub from dc_datasets
      where workspace_id = $1 and (name ilike $2 or file_name ilike $2) order by updated_at desc limit 6`,
    href: (r) => `/app/d/${r.id}`,
  },
];
