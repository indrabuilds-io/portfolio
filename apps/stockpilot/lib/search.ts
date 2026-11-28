import type { SearchSource } from "@p10/core/search-types.ts";

/** What the Ctrl+K command centre searches ($1 = workspace, $2 = "%words%"). Checked against the schema by packages/core/tests/app-search.test.ts. */
export const SEARCH: SearchSource[] = [
  {
    group: "Products",
    sql: `select id::text as id, name as label, sku || case when archived then ' · archived' else '' end as sub from sp_products
      where workspace_id = $1 and (name ilike $2 or sku ilike $2 or category ilike $2 or barcode ilike $2) order by archived, name limit 6`,
    href: (r) => `/app/products/${r.id}`,
  },
  {
    group: "Orders",
    sql: `select id::text as id, coalesce(number::text, '') || ' ' || coalesce(customer, '') as label, kind || ' · ' || status as sub from sp_orders
      where workspace_id = $1 and (number::text ilike $2 or customer ilike $2) order by created_at desc limit 4`,
    href: (r) => `/app/orders/${r.id}`,
  },
  {
    group: "Suppliers",
    sql: `select id::text as id, name as label, coalesce(email, '') as sub from sp_suppliers
      where workspace_id = $1 and (name ilike $2 or email ilike $2) order by name limit 4`,
    href: () => "/app/suppliers",
  },
];
