import "server-only";
import { sql } from "@p10/core/db.ts";
import type { OrderKind, OrderStatus } from "./schema.ts";
import { plan } from "./planning.ts";
import { allocate, batchFor } from "./batches.ts";
import { supplierPerformance, unusualChanges, type Move } from "./checks.ts";
import { checkBarcode } from "./g10-rules.ts";

/**
 * Inventory data, scoped to the signed-in workspace.
 * Stock changes only through sp_movements. Shipping checks stock inside a locked transaction,
 * so two orders can never both take the last units.
 * Rule: inside sql().begin(tx => …) only `tx` is used.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
const cents = (s: string) => {
  const n = Math.round(Number(s) * 100);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const int = (s: string, min = 0, max = 1_000_000) => {
  const n = Number(s);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

export type Product = {
  id: string; sku: string; name: string; category: string; unit: string; cost_cents: number; price_cents: number;
  reorder_point: number; reorder_qty: number; supplier_id: string | null; supplier_name: string | null; archived: boolean;
  on_hand: number; incoming: number; committed: number; sold_30: number; lead_days: number | null;
  parent_id: string | null; parent_name: string | null; options: Record<string, string>; barcode: string; variant_count: number;
};
/** A product with variants only groups them: its numbers are the family's totals and it is never ordered, counted or corrected itself. */
export const stockable = (p: Pick<Product, "variant_count">) => p.variant_count === 0;
export type StockStatus = "out" | "low" | "ok";
export const statusOf = (p: Pick<Product, "on_hand" | "reorder_point">): StockStatus =>
  p.on_hand <= 0 ? "out" : p.on_hand <= p.reorder_point ? "low" : "ok";

export async function listProducts(ws: string, opts: { q?: string; category?: string; status?: string; sort?: string; location?: string } = {}) {
  const loc = opts.location && isUuid(opts.location) ? opts.location : null;
  const db = sql();
  const q = opts.q?.trim().slice(0, 80) ?? "";
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  // A parent's numbers cover itself plus its variants, so it shows the family's totals.
  const rows = await db`
    select p.*, s.name as supplier_name, s.lead_days,
      (select count(*)::int from sp_products c where c.parent_id = p.id and not c.archived) as variant_count,
      (select x.name from sp_products x where x.id = p.parent_id) as parent_name,
      coalesce((select sum(qty) from sp_movements m where m.product_id in (select p.id union all select c.id from sp_products c where c.parent_id = p.id and not c.archived) and (${loc}::uuid is null or m.location_id = ${loc})), 0)::int as on_hand,
      coalesce((select sum(l.qty) from sp_order_lines l join sp_orders o on o.id = l.order_id
        where l.product_id in (select p.id union all select c.id from sp_products c where c.parent_id = p.id and not c.archived) and o.kind = 'purchase' and o.status = 'open'), 0)::int as incoming,
      coalesce((select sum(l.qty) from sp_order_lines l join sp_orders o on o.id = l.order_id
        where l.product_id in (select p.id union all select c.id from sp_products c where c.parent_id = p.id and not c.archived) and o.kind = 'sales' and o.status = 'open'), 0)::int as committed,
      coalesce((select -sum(qty) from sp_movements m where m.product_id in (select p.id union all select c.id from sp_products c where c.parent_id = p.id and not c.archived) and m.kind = 'ship'
        and m.created_at > now() - interval '30 days'), 0)::int as sold_30
    from sp_products p left join sp_suppliers s on s.id = p.supplier_id
    where p.workspace_id = ${ws} and not p.archived
      and (${q} = '' or p.name ilike ${like} or p.sku ilike ${like} or p.barcode ilike ${like})
      and (${opts.category ?? ""} = '' or p.category = ${opts.category ?? ""})
    order by p.category, coalesce((select x.name from sp_products x where x.id = p.parent_id), p.name), p.parent_id nulls first, p.created_at, p.name`;
  let list = rows as unknown as Product[];
  if (opts.status === "low") list = list.filter((p) => stockable(p) && statusOf(p) !== "ok");
  if (opts.status === "out") list = list.filter((p) => stockable(p) && statusOf(p) === "out");
  if (opts.sort === "stock") list = [...list].sort((a, b) => a.on_hand - b.on_hand);
  if (opts.sort === "value") list = [...list].sort((a, b) => b.on_hand * b.cost_cents - a.on_hand * a.cost_cents);
  return list;
}

export async function categories(ws: string) {
  const rows = await sql()`select distinct category from sp_products where workspace_id = ${ws} and not archived and category <> '' order by category`;
  return rows.map((r) => r.category as string);
}

export async function getProduct(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const all = await listProducts(ws);
  return all.find((p) => p.id === id) ?? null;
}

export async function movements(ws: string, productId: string, limit = 60) {
  const rows = await sql()`select m.id, m.qty, m.kind, m.reason, m.user_name, m.created_at, o.number as order_number, o.kind as order_kind, m.order_id,
      sum(m.qty) over (order by m.created_at, m.id) as balance, l.name as location
    from sp_movements m left join sp_orders o on o.id = m.order_id left join sp_locations l on l.id = m.location_id
    where m.workspace_id = ${ws} and m.product_id = ${productId}
    order by m.created_at, m.id`;
  const list = rows as unknown as { id: number; qty: number; kind: string; reason: string; user_name: string; created_at: Date;
    order_number: number | null; order_kind: OrderKind | null; order_id: string | null; balance: number; location: string | null }[];
  return list.map((r) => ({ ...r, balance: Number(r.balance) })).slice(-limit);
}

export async function suppliers(ws: string) {
  const rows = await sql()`select s.*, (select count(*)::int from sp_products p where p.supplier_id = s.id and not p.archived) as products,
      (select count(*)::int from sp_orders o where o.supplier_id = s.id and o.status = 'open') as open_orders
    from sp_suppliers s where s.workspace_id = ${ws} order by s.name`;
  return rows as unknown as { id: string; name: string; email: string; lead_days: number; products: number; open_orders: number }[];
}

export async function saveSupplier(ws: string, input: { name: string; email: string; lead: string }) {
  const name = clean(input.name, 80);
  if (!name) return { error: "Please name the supplier." };
  const lead = int(input.lead || "7", 0, 365);
  if (lead === null) return { error: "Lead time must be 0 to 365 days." };
  await sql()`insert into sp_suppliers (workspace_id, name, email, lead_days) values (${ws}, ${name}, ${clean(input.email, 160)}, ${lead})`;
  return { ok: true as const };
}

async function supplierOk(ws: string, id: string | null) {
  if (!id) return true;
  if (!isUuid(id)) return false;
  const [s] = await sql()`select 1 from sp_suppliers where id = ${id} and workspace_id = ${ws}`;
  return !!s;
}

export async function saveProduct(ws: string, user: string, input: Record<string, string>) {
  const sku = clean(input.sku ?? "", 40).toUpperCase().replace(/\s+/g, "-");
  const name = clean(input.productName ?? "", 120);
  if (!sku) return { error: "Please add a SKU (your product code)." };
  if (!name) return { error: "Please name the product." };
  const cost = cents(input.cost || "0");
  const price = cents(input.price || "0");
  const rp = int(input.reorder_point || "0");
  const rq = int(input.reorder_qty || "0");
  if (cost === null || price === null) return { error: "Prices must be zero or more." };
  if (rp === null || rq === null) return { error: "Reorder numbers must be whole numbers." };
  const supplier = input.supplier || null;
  if (!(await supplierOk(ws, supplier))) return { error: "That supplier was not found." };
  const category = clean(input.category ?? "", 40);
  const dup = await sql()`select id from sp_products where workspace_id = ${ws} and sku = ${sku}`;
  if (dup.length && dup[0]!.id !== input.id) return { error: `SKU ${sku} is already used by another product.` };
  const bc = checkBarcode(input.barcode ?? "");
  if (!bc.ok) return { error: bc.error! };
  if (bc.code) {
    const [other] = await sql()`select id, name from sp_products where workspace_id = ${ws} and barcode = ${bc.code}`;
    if (other && other.id !== input.id) return { error: `Barcode ${bc.code} already belongs to ${other.name}.` };
  }
  if (input.id && isUuid(input.id)) {
    await sql()`update sp_products set sku = ${sku}, name = ${name}, category = ${category}, cost_cents = ${cost}, price_cents = ${price},
      reorder_point = ${rp}, reorder_qty = ${rq}, supplier_id = ${supplier}, barcode = ${bc.code} where id = ${input.id} and workspace_id = ${ws}`;
    return { id: input.id };
  }
  const opening = int(input.opening || "0");
  if (opening === null) return { error: "Opening stock must be a whole number." };
  const id = await sql().begin(async (tx) => {
    const [p] = await tx`insert into sp_products (workspace_id, sku, name, category, cost_cents, price_cents, reorder_point, reorder_qty, supplier_id, barcode)
      values (${ws}, ${sku}, ${name}, ${category}, ${cost}, ${price}, ${rp}, ${rq}, ${supplier}, ${bc.code}) returning id`;
    if (opening > 0) {
      const [l] = await tx`select id from sp_locations where workspace_id = ${ws} order by position, created_at limit 1`;
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name)
        values (${ws}, ${p.id}, ${l?.id ?? null}, ${opening}, 'initial', 'Opening count', ${user})`;
    }
    return p.id as string;
  });
  return { id };
}

/** Manual correction. "Set to" counts are turned into the right +/- movement. */
export async function adjustStock(ws: string, user: string, productId: string, input: { mode: string; qty: string; reason: string; location?: string }) {
  const p = await getProduct(ws, productId);
  if (!p) return { error: "Product not found." };
  if (!stockable(p)) return { error: "Stock is kept per variant. Open the variant to correct it." };
  const [loc] = isUuid(input.location ?? "") ? await sql()`select id from sp_locations where id = ${input.location!} and workspace_id = ${ws}`
    : await sql()`select id from sp_locations where workspace_id = ${ws} order by position, created_at limit 1`;
  if (!loc) return { error: "Choose a location." };
  const reason = clean(input.reason, 120);
  if (!reason) return { error: "Please give a reason (for example: stock count, damaged)." };
  const n = int(input.qty, input.mode === "set" ? 0 : -100000, 1_000_000);
  if (n === null) return { error: "Please enter a whole number." };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [r] = await tx`select coalesce(sum(qty), 0)::int as on_hand from sp_movements where product_id = ${p.id} and location_id = ${loc.id}`;
    const delta = input.mode === "set" ? n - (r.on_hand as number) : n;
    if (delta === 0) return { ok: true as const };
    if ((r.on_hand as number) + delta < 0) return { error: `That would leave ${(r.on_hand as number) + delta} in stock. Stock cannot go below zero.` };
    if (delta > 0) {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name)
        values (${ws}, ${p.id}, ${loc.id}, ${delta}, 'adjust', ${reason}, ${user})`;
    } else {
      for (const part of await allocate(tx, p.id, loc.id, -delta)) {
        await tx`insert into sp_movements (workspace_id, product_id, location_id, batch_id, qty, kind, reason, user_name)
          values (${ws}, ${p.id}, ${loc.id}, ${part.batch_id}, ${-part.qty}, 'adjust', ${reason}, ${user})`;
      }
    }
    return { ok: true as const };
  });
}

export async function archiveProduct(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`update sp_products set archived = true where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Orders ----------

export type Order = {
  id: string; kind: OrderKind; number: number; status: OrderStatus; supplier_id: string | null; supplier_name: string | null;
  customer: string; note: string; expected_on: string | null; created_at: Date; done_at: Date | null; lines: number; total_cents: number;
  location_id: string | null; location_name: string | null;
};

export async function listOrders(ws: string, kind: OrderKind, status?: string) {
  const rows = await sql()`select o.*, s.name as supplier_name, to_char(o.expected_on, 'YYYY-MM-DD') as expected_on,
      (select name from sp_locations x where x.id = o.location_id) as location_name,
      (select count(*)::int from sp_order_lines l where l.order_id = o.id) as lines,
      coalesce((select sum(l.qty * l.unit_cents) from sp_order_lines l where l.order_id = o.id), 0)::int as total_cents
    from sp_orders o left join sp_suppliers s on s.id = o.supplier_id
    where o.workspace_id = ${ws} and o.kind = ${kind} and (${status ?? ""} = '' or o.status = ${status ?? ""})
    order by array_position(array['open','draft','done','cancelled'], o.status), o.number desc`;
  return rows as unknown as Order[];
}

export async function getOrder(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [o] = await sql()`select o.*, s.name as supplier_name, to_char(o.expected_on, 'YYYY-MM-DD') as expected_on, 0 as lines, 0 as total_cents,
      (select name from sp_locations x where x.id = o.location_id) as location_name
    from sp_orders o left join sp_suppliers s on s.id = o.supplier_id where o.id = ${id} and o.workspace_id = ${ws}`;
  if (!o) return null;
  const lines = await sql()`select l.id, l.product_id, l.qty, l.unit_cents, p.sku, p.name, p.unit, l.batch_code, to_char(l.expires_on, 'YYYY-MM-DD') as expires_on,
      coalesce((select sum(qty) from sp_movements m where m.product_id = p.id and (${o.location_id}::uuid is null or m.location_id = ${o.location_id})), 0)::int as on_hand
    from sp_order_lines l join sp_products p on p.id = l.product_id where l.order_id = ${id} order by p.name`;
  return {
    order: o as unknown as Order,
    lines: lines as unknown as { id: string; product_id: string; qty: number; unit_cents: number; sku: string; name: string; unit: string; on_hand: number; batch_code: string; expires_on: string | null }[],
  };
}

export async function createOrder(ws: string, kind: OrderKind, input: { supplier?: string; customer?: string; location?: string }) {
  const [loc] = isUuid(input.location ?? "") ? await sql()`select id from sp_locations where id = ${input.location!} and workspace_id = ${ws}`
    : await sql()`select id from sp_locations where workspace_id = ${ws} order by position, created_at limit 1`;
  if (kind === "purchase") {
    if (!input.supplier || !(await supplierOk(ws, input.supplier))) return { error: "Please choose a supplier." };
  } else if (!clean(input.customer ?? "", 80)) return { error: "Please add the customer's name." };
  const id = await sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [n] = await tx`select coalesce(max(number), ${kind === "purchase" ? 1000 : 5000}) + 1 as next from sp_orders where workspace_id = ${ws} and kind = ${kind}`;
    const [o] = await tx`insert into sp_orders (workspace_id, kind, number, supplier_id, customer, location_id)
      values (${ws}, ${kind}, ${n.next}, ${kind === "purchase" ? input.supplier! : null}, ${clean(input.customer ?? "", 80)}, ${loc?.id ?? null}) returning id`;
    return o.id as string;
  });
  return { id };
}

/**
 * Reorder helper: one draft purchase order per supplier for everything that should be ordered now,
 * using the planned quantity (sales speed × supplier lead time), never less than the product's reorder quantity.
 */
export async function draftReorders(ws: string) {
  const today = new Date().toISOString().slice(0, 10);
  const low = (await listProducts(ws)).filter(stockable)
    .map((p) => ({ ...p, plan: plan(p, today) }))
    .filter((p) => p.supplier_id && ["out", "late", "order-now"].includes(p.plan.risk) && p.plan.suggestQty > 0);
  const bySupplier = new Map<string, typeof low>();
  for (const p of low) bySupplier.set(p.supplier_id!, [...(bySupplier.get(p.supplier_id!) ?? []), p]);
  const created: string[] = [];
  for (const [supplier, items] of bySupplier) {
    const r = await createOrder(ws, "purchase", { supplier });
    if ("error" in r) continue;
    for (const p of items) {
      await sql()`insert into sp_order_lines (order_id, workspace_id, product_id, qty, unit_cents)
        values (${r.id}, ${ws}, ${p.id}, ${p.plan.suggestQty}, ${p.cost_cents})`;
    }
    created.push(r.id);
  }
  return created;
}

export async function setLine(ws: string, orderId: string, input: { product: string; qty: string; price: string }) {
  const found = await getOrder(ws, orderId);
  if (!found) return { error: "Order not found." };
  if (found.order.status !== "draft" && found.order.status !== "open") return { error: "This order is closed." };
  if (found.order.status === "open" && found.order.kind === "purchase") return { error: "This order was already sent to the supplier." };
  if (!isUuid(input.product)) return { error: "Please choose a product." };
  const [p] = await sql()`select id, cost_cents, price_cents,
      exists (select 1 from sp_products c where c.parent_id = sp_products.id and not c.archived) as grouped
    from sp_products where id = ${input.product} and workspace_id = ${ws}`;
  if (!p) return { error: "Product not found." };
  if (p.grouped) return { error: "Choose a variant (size, colour…), not the product group." };
  const qty = int(input.qty, 0, 100000);
  if (qty === null) return { error: "Quantity must be a whole number." };
  const unit = input.price ? cents(input.price) : found.order.kind === "purchase" ? (p.cost_cents as number) : (p.price_cents as number);
  if (unit === null) return { error: "Price must be zero or more." };
  if (qty === 0) {
    await sql()`delete from sp_order_lines where order_id = ${orderId} and product_id = ${p.id}`;
  } else {
    await sql()`insert into sp_order_lines (order_id, workspace_id, product_id, qty, unit_cents) values (${orderId}, ${ws}, ${p.id}, ${qty}, ${unit})
      on conflict (order_id, product_id) do update set qty = excluded.qty, unit_cents = excluded.unit_cents`;
  }
  return { ok: true as const };
}

/**
 * Moves an order forward.
 *  purchase: draft → open (sent to supplier) → done (received: stock goes up)
 *  sales:    draft → open (confirmed)       → done (shipped: stock goes down, only if enough is on hand)
 */
export async function advanceOrder(ws: string, user: string, orderId: string, to: "open" | "done" | "cancelled") {
  const found = await getOrder(ws, orderId);
  if (!found) return { error: "Order not found." };
  const { order: o, lines } = found;
  if (to === "cancelled") {
    if (o.status === "done") return { error: "A finished order cannot be cancelled." };
    await sql()`update sp_orders set status = 'cancelled' where id = ${o.id}`;
    return { ok: true as const };
  }
  if (!lines.length) return { error: "Add at least one product first." };
  if (to === "open") {
    if (o.status !== "draft") return { error: "Only drafts can be sent." };
    await sql()`update sp_orders set status = 'open', opened_at = now() where id = ${o.id}`;
    return { ok: true as const };
  }
  if (o.status !== "open") return { error: o.kind === "purchase" ? "Send the order before receiving it." : "Confirm the order before shipping it." };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sp:${ws}`}))`;
    const [fresh] = await tx`select status from sp_orders where id = ${o.id} for update`;
    if (fresh?.status !== "open") return { error: "This order was already completed." };
    if (o.kind === "sales") {
      const short: string[] = [];
      for (const l of lines) {
        const [r] = await tx`select coalesce(sum(qty), 0)::int as on_hand from sp_movements where product_id = ${l.product_id}
          and (${o.location_id}::uuid is null or location_id = ${o.location_id})`;
        if ((r.on_hand as number) < l.qty) short.push(`${l.name}: need ${l.qty}, have ${r.on_hand}${o.location_name ? ` at ${o.location_name}` : ""}`);
      }
      if (short.length) return { error: `Not enough stock. ${short.join("; ")}.` };
    }
    for (const l of lines) {
      if (o.kind === "purchase") {
        const batch = l.batch_code ? await batchFor(tx, ws, l.product_id, l.batch_code, l.expires_on) : null;
        await tx`insert into sp_movements (workspace_id, product_id, location_id, batch_id, qty, kind, reason, order_id, user_name)
          values (${ws}, ${l.product_id}, ${o.location_id}, ${batch}, ${l.qty}, 'receive', ${`PO-${o.number}`}, ${o.id}, ${user})`;
      } else {
        for (const part of await allocate(tx, l.product_id, o.location_id, l.qty)) {
          await tx`insert into sp_movements (workspace_id, product_id, location_id, batch_id, qty, kind, reason, order_id, user_name)
            values (${ws}, ${l.product_id}, ${o.location_id}, ${part.batch_id}, ${-part.qty}, 'ship', ${`SO-${o.number}`}, ${o.id}, ${user})`;
        }
      }
    }
    await tx`update sp_orders set status = 'done', done_at = now() where id = ${o.id}`;
    return { ok: true as const };
  });
}

// ---------- Dashboard ----------

export async function dashboard(ws: string) {
  const products = (await listProducts(ws)).filter(stockable);
  const value = products.reduce((a, p) => a + Math.max(0, p.on_hand) * p.cost_cents, 0);
  const retail = products.reduce((a, p) => a + Math.max(0, p.on_hand) * p.price_cents, 0);
  const low = products.filter((p) => statusOf(p) === "low");
  const out = products.filter((p) => statusOf(p) === "out");
  const [o] = await sql()`select
      count(*) filter (where kind = 'purchase' and status = 'open')::int as po_open,
      count(*) filter (where kind = 'sales' and status = 'open')::int as so_open,
      count(*) filter (where kind = 'purchase' and status = 'draft')::int as po_draft
    from sp_orders where workspace_id = ${ws}`;
  const weeks = await sql()`select date_trunc('week', created_at)::date as week,
      coalesce(-sum(qty) filter (where kind = 'ship'), 0)::int as out_qty,
      coalesce(sum(qty) filter (where kind = 'receive'), 0)::int as in_qty
    from sp_movements where workspace_id = ${ws} and created_at > now() - interval '8 weeks'
    group by 1 order by 1`;
  const recent = await sql()`select m.qty, m.kind, m.reason, m.user_name, m.created_at, p.name, p.id as product_id
    from sp_movements m join sp_products p on p.id = m.product_id where m.workspace_id = ${ws}
    order by m.created_at desc, m.id desc limit 8`;
  return {
    products: products.length, value, retail, low, out, poOpen: o.po_open as number, soOpen: o.so_open as number, poDraft: o.po_draft as number,
    weeks: weeks as unknown as { week: Date; out_qty: number; in_qty: number }[],
    recent: recent as unknown as { qty: number; kind: string; reason: string; user_name: string; created_at: Date; name: string; product_id: string }[],
  };
}

export function toCsv(products: Product[]) {
  const head = ["SKU", "Name", "Category", "Supplier", "On hand", "Incoming", "Committed", "Reorder point", "Cost", "Price", "Stock value"];
  const esc = (v: string | number) => {
    const s = String(v);
    // Quote cells and stop spreadsheet formulas from running (CSV injection).
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = products.map((p) => [p.sku, p.name, p.category, p.supplier_name ?? "", p.on_hand, p.incoming, p.committed, p.reorder_point,
    (p.cost_cents / 100).toFixed(2), (p.price_cents / 100).toFixed(2), ((Math.max(0, p.on_hand) * p.cost_cents) / 100).toFixed(2)]);
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

// ---------- Alerts and supplier performance ----------

/** Unusual stock changes in the last 30 days (each movement knows the stock it started from). */
export async function stockAlerts(ws: string) {
  const rows = await sql()`select x.* from (
      select m.product_id, p.name, m.qty, m.kind, m.reason, m.created_at,
        (sum(m.qty) over (partition by m.product_id order by m.created_at, m.id) - m.qty)::int as on_hand_before
      from sp_movements m join sp_products p on p.id = m.product_id
      where m.workspace_id = ${ws} and not p.archived) x
    where x.created_at > now() - interval '30 days' and x.kind in ('adjust','ship')`;
  return unusualChanges(rows as unknown as Move[]);
}

/** How each supplier really delivers: received purchase orders vs the expected date and the promised days. */
export async function supplierStats(ws: string) {
  const sups = await suppliers(ws);
  const done = await sql()`select supplier_id, opened_at, to_char(expected_on, 'YYYY-MM-DD') as expected_on, done_at from sp_orders
    where workspace_id = ${ws} and kind = 'purchase' and status = 'done' and opened_at is not null and done_at > now() - interval '180 days'`;
  return sups.map((s) => ({
    ...s,
    perf: supplierPerformance(done.filter((d) => d.supplier_id === s.id) as never, s.lead_days),
  }));
}
