import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { fefo, type Bucket } from "./checks.ts";

/** Batch (lot) helpers. Stock taken out is split across batches, earliest expiry first. */
type Tx = TransactionSql<Record<string, unknown>>;

export async function buckets(db: Tx | ReturnType<typeof sql>, productId: string, locationId: string | null) {
  const rows = await db`select m.batch_id, to_char(b.expires_on, 'YYYY-MM-DD') as expires_on, sum(m.qty)::int as on_hand
    from sp_movements m left join sp_batches b on b.id = m.batch_id
    where m.product_id = ${productId} and (${locationId}::uuid is null or m.location_id = ${locationId})
    group by m.batch_id, b.expires_on`;
  return rows as unknown as Bucket[];
}

/**
 * Splits a removal of `qty` across batches (first expiring first). Stock without a batch is used last.
 * When batches and unbatched stock disagree with the total (old data), the rest comes from "no batch".
 */
export async function allocate(tx: Tx, productId: string, locationId: string | null, qty: number) {
  const b = await buckets(tx, productId, locationId);
  const split = fefo(b, qty);
  if (split) return split;
  const batched = fefo(b.filter((x) => x.batch_id !== null), Math.min(qty, b.filter((x) => x.batch_id !== null && x.on_hand > 0).reduce((a, x) => a + x.on_hand, 0))) ?? [];
  const taken = batched.reduce((a, x) => a + x.qty, 0);
  return [...batched, ...(qty - taken > 0 ? [{ batch_id: null, qty: qty - taken }] : [])];
}

/** Finds or creates a batch for a product by its lot code. */
export async function batchFor(tx: Tx, ws: string, productId: string, code: string, expiresOn: string | null) {
  const c = code.replace(/\u0000/g, "").trim().toUpperCase().slice(0, 40);
  if (!c) return null;
  const [b] = await tx`insert into sp_batches (workspace_id, product_id, code, expires_on) values (${ws}, ${productId}, ${c}, ${expiresOn})
    on conflict (product_id, code) do update set expires_on = coalesce(excluded.expires_on, sp_batches.expires_on) returning id`;
  return b!.id as string;
}

export async function productBatches(ws: string, productId: string) {
  const rows = await sql()`select b.id, b.code, to_char(b.expires_on, 'YYYY-MM-DD') as expires_on, l.name as location,
      coalesce(sum(m.qty), 0)::int as on_hand
    from sp_batches b left join sp_movements m on m.batch_id = b.id left join sp_locations l on l.id = m.location_id
    where b.product_id = ${productId} and b.workspace_id = ${ws}
    group by b.id, l.name having coalesce(sum(m.qty), 0) <> 0 order by b.expires_on nulls last, b.code`;
  return rows as unknown as { id: string; code: string; expires_on: string | null; location: string | null; on_hand: number }[];
}

/** Batches with stock that expire within `days` (or already have). */
export async function expiringBatches(ws: string, days = 30) {
  const rows = await sql()`select b.code, to_char(b.expires_on, 'YYYY-MM-DD') as expires_on, p.name, p.id as product_id,
      coalesce(sum(m.qty), 0)::int as on_hand
    from sp_batches b join sp_products p on p.id = b.product_id left join sp_movements m on m.batch_id = b.id
    where b.workspace_id = ${ws} and b.expires_on is not null and b.expires_on <= current_date + ${days}::int and not p.archived
    group by b.id, p.id having coalesce(sum(m.qty), 0) > 0 order by b.expires_on`;
  return rows as unknown as { code: string; expires_on: string; name: string; product_id: string; on_hand: number }[];
}

/** Lot code and expiry for a line on an open purchase order (used when it is received). */
export async function setLineBatch(ws: string, orderId: string, productId: string, code: string, expires: string) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(expires) && !Number.isNaN(Date.parse(expires)) ? expires : null;
  const c = code.replace(/\u0000/g, "").trim().toUpperCase().slice(0, 40);
  if (!c && date) return { error: "Add the lot code that goes with the expiry date." };
  const [o] = await sql()`select status, kind from sp_orders where id = ${orderId} and workspace_id = ${ws}`;
  if (!o || o.kind !== "purchase" || o.status === "done" || o.status === "cancelled") return { error: "Lots can be added to open purchase orders only." };
  await sql()`update sp_order_lines set batch_code = ${c}, expires_on = ${date} where order_id = ${orderId} and product_id = ${productId} and workspace_id = ${ws}`;
  return { ok: true as const };
}
