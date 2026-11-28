import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Clients",
    sql: `select id::text as id, name as label, coalesce(contact_name, '') as sub from cs_clients
      where workspace_id = $1 and not restricted and (name ilike $2 or contact_name ilike $2 or contact_email ilike $2) order by name limit 6`,
    href: (r) => `/app/c/${r.id}`,
  },
  // G8: approvals, projects and files. Restricted clients are left out of search for everyone.
  {
    group: "Approvals",
    sql: `select a.id::text as id, a.client_id::text as client_id, a.title as label, c.name || ' · ' || a.status as sub
      from cs_approvals a join cs_clients c on c.id = a.client_id
      where a.workspace_id = $1 and not c.restricted and a.title ilike $2 order by a.created_at desc limit 6`,
    href: (r) => `/app/c/${r.client_id}/a/${r.id}`,
  },
  {
    group: "Projects",
    sql: `select p.id::text as id, p.client_id::text as client_id, p.name as label, c.name as sub
      from cs_projects p join cs_clients c on c.id = p.client_id
      where p.workspace_id = $1 and not c.restricted and p.name ilike $2 order by p.name limit 6`,
    href: (r) => `/app/c/${r.client_id}?p=${r.id}`,
  },
  {
    group: "Files",
    sql: `select f.id::text as id, f.client_id::text as client_id, f.name as label, c.name as sub
      from cs_files f join cs_clients c on c.id = f.client_id
      where f.workspace_id = $1 and not c.restricted and f.name ilike $2 order by f.created_at desc limit 6`,
    href: (r) => `/app/c/${r.client_id}?tab=files`,
  },
];
