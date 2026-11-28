import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./inventory.ts";
import { allocate } from "./batches.ts";

/** Locations (stores, warehouses), stock per location, transfers between them and customer returns. */
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const int = (s: string, min = 1, max = 1_000_000) => { const n = Number(s); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

export type Location = { id: string; name: string; units: number; value_cents: number; products: number };

/** Every workspace has at least one location; the first is created on first use. */
export async function ensureLocation(ws: string) {
  const [l] = await sql()`select id from sp_locations where workspace_id = ${ws} order by position, created_at limit 1`;
  if (l) return l.id as string;
  const [n] = await sql()`insert into sp_locations (workspace_id, name) values (${ws}, 'Main store') returning id`;
  await sql()`update sp_movements set location_id = ${n!.id} where workspace_id = ${ws} and location_id is null`;
  return n!.id as string;
}

export async function listLocations(ws: string) {
  await ensureLocation(ws);
  const rows = await sql()`select l.id, l.name,
      coalesce((select sum(m.qty) from sp_movements m where m.location_id = l.id), 0)::int as units,
      coalesce((select sum(m.qty * p.cost_cents) from sp_movements m join sp_products p on p.id = m.product_id where m.location_id = l.id and not p.archived), 0)::bigint as value_cents,
      (select count(*)::int from (select m.product_id from sp_movements m where m.location_id = l.id group by m.product_id having sum(m.qty) > 0) x) as products
    from sp_locations l where l.workspace_id = ${ws} order by l.position, l.created_at`;
  return rows.map((r) => ({ ...r, value_cents: Number(r.value_cents) })) as unknown as Location[];
}

export async function locationOk(ws: string, id: string) {
  if (!isUuid(id)) return false;
  const [l] = await sql()`select 1 from sp_locations where id = ${id} and workspace_id = ${ws}`;
  return !!l;
}

export async function addLocation(ws: string, name: string) {
  const n = clean(name, 60);
  if (!n) return { error: "Name the location." };
  const [c] = await sql()`select count(*)::int as n from sp_locations where workspace_id = ${ws}`;
  if ((c!.n as number) >= 20) return { error: "Up to 20 locations." };
  const [dup] = await sql()`select 1 from sp_locations where workspace_id = ${ws} and lower(name) = lower(${n})`;
  if (dup) return { error: `There is already a location called ${n}.` };
  await sql()`insert into sp_locations (workspace_id, name, position) values (${ws}, ${n}, ${c!.n as number})`;
  return { ok: true as const };
}

/** Stock of one product in each location. */
export async function stockByLocation(ws: string, productId: string) {
  if (!isUuid(productId)) return [];
  const rows = await sql()`select l.id, l.name, coalesce(sum(m.qty), 0)::int as on_hand
    from sp_locations l left join sp_movements m on m.location_id = l.id and m.product_id = ${productId}
    where l.workspace_id = ${ws} group by l.id order by l.position, l.created_at`;
  return rows as unknown as { id: string; name: string; on_hand: number }[];
}

/** Moves stock between locations: one movement out, one in, under a lock so the source can never go below zero. */
export async function transfer(ws: string, user: string, input: { product: string; from: string; to: string; qty: string; note: string }) {
  if (!isUuid(input.product)) return { error: "Choose a product." };
  if (input.from === input.to) return { error: "Choose two different locations." };
  if (!(await locationOk(ws, input.from)) || !(await locationOk(ws, input.to))) return { error: "Choose two locations." };
  const qty = int(input.qty);
  if (qty === null) return { error: "Enter how many to move (a whole number)." };
  const [p] = await sql()`select id, name from sp_products where id = ${input.product} and workspace_id = ${ws}`;
  if (!p) return { error: "Product not found." };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [r] = await tx`select coalesce(sum(qty), 0)::int as n from sp_movements where product_id = ${p.id} and location_id = ${input.from}`;
    if ((r!.n as number) < qty) return { error: `Only ${r!.n} ${p.name} at that location.` };
    const [n] = await tx`select coalesce(max(number), 100) + 1 as next from sp_transfers where workspace_id = ${ws}`;
    const [t] = await tx`insert into sp_transfers (workspace_id, number, from_location, to_location, note, user_name)
      values (${ws}, ${n!.next}, ${input.from}, ${input.to}, ${clean(input.note, 200)}, ${user}) returning id, number`;
    const reason = `TR-${t!.number}`;
    for (const part of await allocate(tx, p.id, input.from, qty)) {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, batch_id, qty, kind, reason, transfer_id, user_name)
        values (${ws}, ${p.id}, ${input.from}, ${part.batch_id}, ${-part.qty}, 'transfer', ${reason}, ${t!.id}, ${user}),
               (${ws}, ${p.id}, ${input.to}, ${part.batch_id}, ${part.qty}, 'transfer', ${reason}, ${t!.id}, ${user})`;
    }
    return { ok: true as const, number: t!.number as number };
  });
}

export async function recentTransfers(ws: string) {
  const rows = await sql()`select t.number, t.note, t.user_name, t.created_at, lf.name as from_name, lt.name as to_name,
      p.name as product, p.id as product_id, sum(m.qty)::int as qty
    from sp_transfers t join sp_locations lf on lf.id = t.from_location join sp_locations lt on lt.id = t.to_location
    join sp_movements m on m.transfer_id = t.id and m.qty > 0 join sp_products p on p.id = m.product_id
    where t.workspace_id = ${ws} group by t.id, lf.name, lt.name, p.id order by t.created_at desc limit 20`;
  return rows as unknown as { number: number; note: string; user_name: string; created_at: Date; from_name: string; to_name: string; product: string; product_id: string; qty: number }[];
}

/** A customer return. Good items go back on the shelf (a stock movement); damaged ones are only recorded. */
export async function recordReturn(ws: string, user: string, input: { product: string; location: string; qty: string; condition: string; reason: string; customer: string }) {
  if (!isUuid(input.product)) return { error: "Product not found." };
  if (!(await locationOk(ws, input.location))) return { error: "Choose a location." };
  const qty = int(input.qty);
  if (qty === null) return { error: "Enter how many came back (a whole number)." };
  const condition = input.condition === "damaged" ? "damaged" : "restock";
  const reason = clean(input.reason, 160);
  if (!reason) return { error: "Say why it came back (for example: wrong size, faulty)." };
  const [p] = await sql()`select id from sp_products where id = ${input.product} and workspace_id = ${ws}`;
  if (!p) return { error: "Product not found." };
  const [g] = await sql()`select 1 from sp_products where parent_id = ${p.id} and not archived limit 1`;
  if (g) return { error: "Choose the variant that came back (size, colour…)." };
  await sql().begin(async (tx) => {
    await tx`insert into sp_returns (workspace_id, product_id, location_id, qty, condition, reason, customer, user_name)
      values (${ws}, ${p.id}, ${input.location}, ${qty}, ${condition}, ${reason}, ${clean(input.customer, 80)}, ${user})`;
    if (condition === "restock") {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name)
        values (${ws}, ${p.id}, ${input.location}, ${qty}, 'return', ${`Return: ${reason}`}, ${user})`;
    }
  });
  return { ok: true as const, restocked: condition === "restock" };
}

export async function productReturns(ws: string, productId: string) {
  if (!isUuid(productId)) return [];
  const rows = await sql()`select r.qty, r.condition, r.reason, r.customer, r.created_at, l.name as location
    from sp_returns r join sp_locations l on l.id = r.location_id where r.product_id = ${productId} and r.workspace_id = ${ws}
    order by r.created_at desc limit 20`;
  return rows as unknown as { qty: number; condition: "restock" | "damaged"; reason: string; customer: string; created_at: Date; location: string }[];
}
