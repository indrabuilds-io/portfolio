import "server-only";
import { sql } from "@p10/core/db.ts";
import { notify } from "@p10/core/notify.ts";

/** After stock goes down: tell the team when a product is at or below its reorder point (once while unread). */
export async function notifyIfLow(ws: string, productId: string, actor: string) {
  if (!/^[0-9a-f-]{36}$/i.test(productId)) return;
  const [p] = await sql()`select p.id, p.name, p.sku, p.reorder_point, coalesce(sum(m.qty), 0)::int as on_hand
    from sp_products p left join sp_movements m on m.product_id = p.id
    where p.id = ${productId} and p.workspace_id = ${ws} and not p.archived group by p.id`;
  if (!p || (p.on_hand as number) > (p.reorder_point as number)) return;
  await notify("stockpilot", ws, { to: "all", except: actor, kind: "low_stock", href: `/app/products/${p.id}`, dedupe: `low:${p.id}`,
    body: `${p.name} (${p.sku}) is down to ${p.on_hand}, at or below its reorder point of ${p.reorder_point}.` });
}
