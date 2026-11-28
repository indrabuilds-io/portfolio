import "server-only";
import { sql } from "@p10/core/db.ts";
import { checkBarcode, combos, demandTrend, parseOptions, sameOptions, variantLabel, variantSku, weeklySeries, TREND_WEEKS } from "./g10-rules.ts";
import { getProduct, isUuid, listProducts, stockable } from "./inventory.ts";

/**
 * G10: variants, barcode lookup, demand trend.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

export async function variantsOf(ws: string, parentId: string) {
  return (await listProducts(ws)).filter((p) => p.parent_id === parentId);
}

/** Creates one variant per missing combination. Each copies the parent's prices, supplier and reorder numbers. */
export async function addVariants(ws: string, parentId: string, text: string) {
  const parent = await getProduct(ws, parentId);
  if (!parent) return { error: "Product not found." };
  if (parent.parent_id) return { error: "This is already a variant. Add variants to the main product." };
  if (stockable(parent) && (parent.on_hand !== 0 || parent.incoming > 0 || parent.committed > 0)) {
    return { error: `This product has ${parent.on_hand} in stock or is on open orders. Variants keep their own stock, so start variants on a product with no stock, or set it to 0 first.` };
  }
  const parsed = parseOptions(text);
  if ("error" in parsed) return parsed;
  const existing = await variantsOf(ws, parent.id);
  const wanted = combos(parsed.options).filter((c) => !existing.some((e) => sameOptions(e.options, c)));
  if (!wanted.length) return { error: "All of those variants already exist." };
  const skus = wanted.map((c) => variantSku(parent.sku, c));
  const taken = await sql()`select sku from sp_products where workspace_id = ${ws} and sku in ${sql()(skus)}`;
  if (taken.length) return { error: `SKU ${taken[0]!.sku} is already used. Rename that product first.` };
  if (new Set(skus).size !== skus.length) return { error: "Two variants would get the same SKU. Make the values more different." };
  await sql().begin(async (tx) => {
    for (const [i, c] of wanted.entries()) {
      await tx`insert into sp_products (workspace_id, sku, name, category, unit, cost_cents, price_cents, reorder_point, reorder_qty, supplier_id, parent_id, options, created_at)
        values (${ws}, ${skus[i]!}, ${`${parent.name} · ${variantLabel(c)}`}, ${parent.category}, ${parent.unit}, ${parent.cost_cents}, ${parent.price_cents},
          ${parent.reorder_point}, ${parent.reorder_qty}, ${parent.supplier_id}, ${parent.id}, ${tx.json(c)}, now() + make_interval(secs => ${i}::float8 / 1000))`;
    }
  });
  return { ok: true as const, added: wanted.length };
}

/** Finds a product by barcode (exact) or SKU. */
export async function lookupCode(ws: string, raw: string) {
  const bc = checkBarcode(raw);
  if (!bc.code) return { found: null, check: bc };
  const [p] = await sql()`select id from sp_products where workspace_id = ${ws} and not archived
    and (barcode = ${bc.code} or upper(sku) = ${raw.trim().toUpperCase().slice(0, 40)}) order by (barcode = ${bc.code}) desc limit 1`;
  return { found: (p?.id as string | undefined) ?? null, check: bc };
}

async function weeklyShipped(ws: string, ids: string[] | null) {
  const rows = await sql()`select date_trunc('week', created_at) as week, product_id, (-sum(qty))::int as qty from sp_movements
    where workspace_id = ${ws} and kind = 'ship' and created_at > now() - ${`${TREND_WEEKS * 7 + 7} days`}::interval
      and (${ids === null} or product_id in ${sql()(ids?.length ? ids : ["00000000-0000-0000-0000-000000000000"])})
    group by 1, 2`;
  return rows as unknown as { week: Date; product_id: string; qty: number }[];
}

/** One product's weekly demand; a product group adds up its variants. */
export async function productDemand(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const ids = [id, ...(await sql()`select id from sp_products where parent_id = ${id} and workspace_id = ${ws}`).map((r) => r.id as string)];
  const series = weeklySeries(await weeklyShipped(ws, ids), new Date());
  return { series, ...demandTrend(series) };
}

/** Every sellable product with its 12-week series and trend; groups appear as one line with their variants' total. */
export async function demandTrends(ws: string) {
  const products = await listProducts(ws);
  const rows = await weeklyShipped(ws, null);
  const today = new Date();
  const famOf = new Map(products.map((p) => [p.id, p.parent_id ?? p.id]));
  return products
    .filter((p) => !p.parent_id)
    .map((p) => {
      const series = weeklySeries(rows.filter((r) => famOf.get(r.product_id) === p.id), today);
      return { p, series, ...demandTrend(series) };
    });
}
