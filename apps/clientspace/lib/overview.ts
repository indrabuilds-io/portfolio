import "server-only";
import { sql } from "@p10/core/db.ts";

/**
 * U5 dashboard data (UI/UX plan part 6, ClientSpace): upcoming milestones, recent files, progress per client.
 * Only for the clients this person may see (the ids come from listClients, which applies G8 restrictions).
 */
export async function overview(ws: string, clientIds: string[]) {
  const ids = clientIds.length ? clientIds : ["00000000-0000-0000-0000-000000000000"];
  const milestones = await sql()`select m.id, m.title, m.due_date::text as due, c.name as client
    from cs_milestones m join cs_clients c on c.id = m.client_id
    where m.workspace_id = ${ws} and m.client_id = any(${ids}::uuid[]) and m.done_at is null
    order by m.due_date nulls last, m.position limit 4`;
  const files = await sql()`select f.id, f.name, f.created_at, f.from_client, c.name as client
    from cs_files f join cs_clients c on c.id = f.client_id
    where f.workspace_id = ${ws} and f.client_id = any(${ids}::uuid[]) order by f.created_at desc limit 4`;
  const progress = await sql()`select client_id, count(*)::int as total, count(done_at)::int as done
    from cs_milestones where workspace_id = ${ws} and client_id = any(${ids}::uuid[]) group by client_id`;
  return {
    milestones: milestones as unknown as { id: string; title: string; due: string | null; client: string }[],
    files: files as unknown as { id: string; name: string; created_at: Date; from_client: boolean; client: string }[],
    progress: new Map(progress.map((p) => [p.client_id as string, { done: p.done as number, total: p.total as number }])),
  };
}
