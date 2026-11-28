import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Tickets",
    sql: `select id::text as id, '#' || number::text || ' ' || subject as label, customer_name || ' · ' || status as sub, number::text as number from hd_tickets
      where workspace_id = $1 and (subject ilike $2 or customer_name ilike $2 or customer_email ilike $2 or number::text ilike $2) order by updated_at desc limit 6`,
    href: (r) => `/app/t/${r.number}`,
  },
  {
    group: "Customers",
    sql: `select id::text as id, name as label, coalesce(nullif(company, ''), email) as sub from hd_customers
      where workspace_id = $1 and (name ilike $2 or email ilike $2 or company ilike $2) order by name limit 4`,
    href: (r) => `/app/customers/${r.id}`,
  },
  {
    group: "Help articles",
    sql: `select id::text as id, title as label, category || case when published then '' else ' · draft' end as sub from hd_articles
      where workspace_id = $1 and (title ilike $2 or body ilike $2) order by updated_at desc limit 4`,
    href: (r) => `/app/kb/${r.id}`,
  },
];
