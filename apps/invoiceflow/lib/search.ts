import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Invoices and estimates",
    sql: `select i.id::text as id, i.number::text || ' · ' || c.name as label, i.kind || ' · due ' || coalesce(i.due_date::text, '-') as sub from iv_invoices i join iv_clients c on c.id = i.client_id
      where i.workspace_id = $1 and (i.number::text ilike $2 or c.name ilike $2) order by i.issue_date desc limit 6`,
    href: (r) => `/app/invoices/${r.id}`,
  },
  {
    group: "Clients",
    sql: `select id::text as id, name as label, coalesce(email, '') as sub from iv_clients
      where workspace_id = $1 and (name ilike $2 or email ilike $2) order by name limit 4`,
    href: (r) => `/app/clients/${r.id}`,
  },
];
