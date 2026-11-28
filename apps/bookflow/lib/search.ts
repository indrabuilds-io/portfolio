import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Customers",
    sql: `select id::text as id, name as label, email as sub from bf_customers
      where workspace_id = $1 and (name ilike $2 or email ilike $2) order by name limit 6`,
    href: (r) => `/app/customers/${r.id}`,
  },
  {
    group: "Services",
    sql: `select id::text as id, name as label, duration_min::text || ' min' as sub from bf_services
      where workspace_id = $1 and name ilike $2 order by name limit 4`,
    href: () => "/app/services",
  },
];
