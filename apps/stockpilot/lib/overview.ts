import "server-only";
import { sql } from "@p10/core/db.ts";

/** U5 dashboard data (UI/UX plan part 6, StockPilot): suppliers with goods on the way, and stock count discrepancies. */
export async function overview(ws: string) {
  const suppliers = await sql()`select s.id, s.name, count(o.id)::int as open,
      to_char(min(o.expected_on), 'YYYY-MM-DD') as next_on,
      count(*) filter (where o.expected_on < current_date)::int as late
    from sp_suppliers s join sp_orders o on o.supplier_id = s.id and o.kind = 'purchase' and o.status = 'open'
    where s.workspace_id = ${ws} group by s.id, s.name order by late desc, min(o.expected_on) nulls last, s.name limit 4`;
  const [last] = await sql()`select c.id, c.number, c.status, l.name as place,
      (select count(*)::int from sp_count_lines x where x.count_id = c.id and x.counted is not null and x.counted <> x.ledger) as off,
      (select coalesce(sum(x.counted - x.ledger), 0)::int from sp_count_lines x where x.count_id = c.id and x.counted is not null) as net,
      (select count(*)::int from sp_count_lines x where x.count_id = c.id) as lines
    from sp_counts c join sp_locations l on l.id = c.location_id
    where c.workspace_id = ${ws} order by c.created_at desc limit 1`;
  const [{ open }] = (await sql()`select count(*)::int as open from sp_counts where workspace_id = ${ws} and status = 'open'`) as unknown as [{ open: number }];
  return {
    suppliers: suppliers as unknown as { id: string; name: string; open: number; next_on: string | null; late: number }[],
    lastCount: (last ?? null) as { id: string; number: number; status: string; place: string; off: number; net: number; lines: number } | null,
    openCounts: open,
  };
}
