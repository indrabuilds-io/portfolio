import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Projects",
    sql: `select id::text as id, name as label, coalesce(description, '') as sub from tb_projects
      where workspace_id = $1 and name ilike $2 order by name limit 4`,
    href: (r) => `/app/p/${r.id}`,
  },
  {
    group: "Tasks",
    sql: `select t.id::text as id, t.title as label, p.name as sub, t.project_id::text as project_id from tb_tasks t join tb_projects p on p.id = t.project_id
      where t.workspace_id = $1 and t.title ilike $2 order by t.completed_at is not null, t.updated_at desc limit 6`,
    href: (r) => `/app/p/${r.project_id}?task=${r.id}`,
  },
];
