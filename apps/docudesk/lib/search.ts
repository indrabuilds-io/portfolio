import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Documents",
    sql: `select id::text as id, title as label, coalesce(file_name, '') as sub from dd_documents
      where workspace_id = $1 and trashed_at is null and (title ilike $2 or file_name ilike $2)
        and (folder_id is null or not exists (select 1 from dd_folders rf where rf.id = folder_id and rf.restricted))
      order by updated_at desc limit 6`,
    href: (r) => `/app/doc/${r.id}`,
  },
];
