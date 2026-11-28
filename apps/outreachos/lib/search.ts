import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Jobs",
    sql: `select id::text as id, title || ' · ' || company as label, coalesce(location, '') || ' · ' || status as sub from oo_jobs
      where workspace_id = $1 and (title ilike $2 or company ilike $2) order by updated_at desc limit 6`,
    href: (r) => `/app/jobs/${r.id}`,
  },
  {
    group: "Contacts",
    sql: `select id::text as id, name as label, coalesce(role, '') || ' · ' || coalesce(company, '') as sub from oo_contacts
      where workspace_id = $1 and (name ilike $2 or company ilike $2) order by name limit 4`,
    href: () => "/app/contacts",
  },
];
