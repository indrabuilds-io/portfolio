import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Bugs",
    sql: `select b.id::text as id, p.key || '-' || b.number::text || ' ' || b.title as label, b.status || ' · ' || b.priority as sub, p.key || '-' || b.number::text as ref
      from bb_bugs b join bb_projects p on p.id = b.project_id
      where b.workspace_id = $1 and (b.title ilike $2 or (p.key || '-' || b.number::text) ilike $2) order by b.updated_at desc limit 6`,
    href: (r) => `/app/b/${r.ref}`,
  },
  {
    group: "Projects",
    sql: `select id::text as id, name as label, key as sub from bb_projects
      where workspace_id = $1 and (name ilike $2 or key ilike $2) order by name limit 4`,
    href: () => "/app/projects",
  },
];
