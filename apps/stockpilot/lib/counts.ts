import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./inventory.ts";
import { countDiffs, type CountLine } from "./checks.ts";
import { allocate } from "./batches.ts";

/**
 * Stock counts: freeze what the ledger says at one location, enter what is really on the shelf,
 * see the differences (with the movements since the last count to investigate), then apply them as adjustments.
 */
export async function startCount(ws: string, user: string, locationId: string) {
  if (!isUuid(locationId)) return { error: "Choose a location." };
  const [l] = await sql()`select id from sp_locations where id = ${locationId} and workspace_id = ${ws}`;
  if (!l) return { error: "Choose a location." };
  const [open] = await sql()`select id from sp_counts where workspace_id = ${ws} and location_id = ${locationId} and status = 'open'`;
  if (open) return { ok: true as const, id: open.id as string };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [n] = await tx`select coalesce(max(number), 0) + 1 as next from sp_counts where workspace_id = ${ws}`;
    const [c] = await tx`insert into sp_counts (workspace_id, number, location_id, user_name) values (${ws}, ${n!.next}, ${locationId}, ${user}) returning id`;
    await tx`insert into sp_count_lines (count_id, product_id, ledger)
      select ${c!.id}, p.id, coalesce((select sum(qty) from sp_movements m where m.product_id = p.id and m.location_id = ${locationId}), 0)::int
      from sp_products p where p.workspace_id = ${ws} and not p.archived
        and not exists (select 1 from sp_products c where c.parent_id = p.id and not c.archived)`;
    return { ok: true as const, id: c!.id as string };
  });
}

export async function getCount(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [c] = await sql()`select c.*, l.name as location from sp_counts c join sp_locations l on l.id = c.location_id where c.id = ${id} and c.workspace_id = ${ws}`;
  if (!c) return null;
  const lines = await sql()`select cl.product_id, p.name, p.sku, p.cost_cents, cl.ledger, cl.counted
    from sp_count_lines cl join sp_products p on p.id = cl.product_id where cl.count_id = ${id} order by p.category, p.name`;
  const typed = lines as unknown as (CountLine & { sku: string })[];
  // Investigation: what moved at this location for each differing product since the previous count (or 30 days).
  const [prev] = await sql()`select applied_at from sp_counts where workspace_id = ${ws} and location_id = ${c.location_id} and status = 'applied' and id <> ${id} order by applied_at desc limit 1`;
  const since = (prev?.applied_at as Date | undefined) ?? new Date(Date.now() - 30 * 86400_000);
  const diffs = countDiffs(typed);
  const ids = diffs.diffs.map((d) => d.product_id);
  const moves = ids.length ? await sql()`select product_id, qty, kind, reason, user_name, created_at from sp_movements
    where location_id = ${c.location_id} and product_id = any(${ids}::uuid[]) and created_at > ${since} and created_at <= ${c.created_at}
    order by created_at desc` : [];
  const [later] = await sql()`select count(*)::int as n from sp_movements where location_id = ${c.location_id} and created_at > ${c.created_at}`;
  return {
    count: c as unknown as { id: string; number: number; status: "open" | "applied"; location: string; location_id: string; user_name: string; created_at: Date; applied_at: Date | null },
    lines: typed, ...diffs, since,
    moves: moves as unknown as { product_id: string; qty: number; kind: string; reason: string; user_name: string; created_at: Date }[],
    movedSince: (later!.n as number) ?? 0,
  };
}

export async function saveCounted(ws: string, id: string, values: Record<string, string>) {
  const found = await getCount(ws, id);
  if (!found) return { error: "Count not found." };
  if (found.count.status !== "open") return { error: "This count was already applied." };
  for (const l of found.lines) {
    const raw = values[`c_${l.product_id}`];
    if (raw === undefined) continue;
    const t = raw.trim();
    const n = t === "" ? null : Number(t);
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 1_000_000)) return { error: `${l.name}: enter a whole number (or leave it blank).` };
    await sql()`update sp_count_lines set counted = ${n} where count_id = ${id} and product_id = ${l.product_id}`;
  }
  return { ok: true as const };
}

/** Applies each difference as an adjustment at that location ("Stock count #N"); removals follow first-expiring-first-out. */
export async function applyCount(ws: string, user: string, id: string) {
  const found = await getCount(ws, id);
  if (!found) return { error: "Count not found." };
  if (found.count.status !== "open") return { error: "This count was already applied." };
  if (!found.counted) return { error: "Enter at least one counted number first." };
  const c = found.count;
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [fresh] = await tx`select status from sp_counts where id = ${id} for update`;
    if (fresh?.status !== "open") return { error: "This count was already applied." };
    for (const d of found.diffs) {
      const reason = `Stock count #${c.number}`;
      if (d.diff > 0) {
        await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name) values (${ws}, ${d.product_id}, ${c.location_id}, ${d.diff}, 'adjust', ${reason}, ${user})`;
      } else {
        for (const part of await allocate(tx, d.product_id, c.location_id, -d.diff)) {
          await tx`insert into sp_movements (workspace_id, product_id, location_id, batch_id, qty, kind, reason, user_name)
            values (${ws}, ${d.product_id}, ${c.location_id}, ${part.batch_id}, ${-part.qty}, 'adjust', ${reason}, ${user})`;
        }
      }
    }
    await tx`update sp_counts set status = 'applied', applied_at = now() where id = ${id}`;
    return { ok: true as const, changed: found.diffs.length };
  });
}

export async function listCounts(ws: string) {
  const rows = await sql()`select c.id, c.number, c.status, c.created_at, c.applied_at, c.user_name, l.name as location,
      (select count(*)::int from sp_count_lines x where x.count_id = c.id and x.counted is not null) as counted,
      (select count(*)::int from sp_count_lines x where x.count_id = c.id and x.counted is not null and x.counted <> x.ledger) as diffs
    from sp_counts c join sp_locations l on l.id = c.location_id where c.workspace_id = ${ws} order by c.created_at desc limit 30`;
  return rows as unknown as { id: string; number: number; status: string; created_at: Date; applied_at: Date | null; user_name: string; location: string; counted: number; diffs: number }[];
}
