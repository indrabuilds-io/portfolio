import "server-only";
import type { Sql } from "@p10/core/db.ts";
import { ean13 } from "./g10-rules.ts";

// A small coffee-gear shop.
const SUPPLIERS: [string, string, number][] = [
  ["Highland Roasters", "orders@highland.example", 5],
  ["BrewTech Supply", "sales@brewtech.example", 12],
  ["Mugworks Ceramics", "hello@mugworks.example", 20],
];

// [sku, name, category, cost, price, reorder point, reorder qty, supplier, starting stock, units sold per week]
type P = [string, string, string, number, number, number, number, number, number, number];
const PRODUCTS: P[] = [
  ["BEAN-ETH-1K", "Ethiopia Yirgacheffe 1 kg", "Coffee beans", 1450, 3200, 15, 40, 0, 46, 9],
  ["BEAN-COL-1K", "Colombia Huila 1 kg", "Coffee beans", 1250, 2800, 15, 40, 0, 31, 11],
  ["BEAN-BRA-1K", "Brazil Cerrado 1 kg", "Coffee beans", 980, 2400, 20, 50, 0, 14, 8],
  ["BEAN-KEN-250", "Kenya AA 250 g", "Coffee beans", 520, 1400, 25, 60, 0, 72, 10],
  ["BEAN-DEC-1K", "Swiss Water Decaf 1 kg", "Coffee beans", 1350, 2900, 8, 20, 0, 0, 3],
  ["GRD-HAND-01", "Hand grinder, steel burr", "Equipment", 3200, 7900, 5, 10, 1, 12, 1],
  ["GRD-ELEC-02", "Electric grinder, 40 settings", "Equipment", 8400, 18900, 4, 8, 1, 3, 1],
  ["KTL-GOOSE-1L", "Gooseneck kettle 1 L", "Equipment", 2600, 5900, 6, 12, 1, 18, 2],
  ["SCL-BREW-01", "Brew scale with timer", "Equipment", 1800, 3900, 6, 12, 1, 9, 2],
  ["DRP-V60-02", "Pour-over dripper, size 02", "Equipment", 900, 2400, 10, 24, 1, 27, 3],
  ["FLT-V60-100", "Paper filters, 100 pack", "Supplies", 220, 690, 40, 120, 1, 35, 18],
  ["FLT-CHM-100", "Chemex filters, 100 pack", "Supplies", 480, 1190, 20, 60, 1, 64, 6],
  ["CLN-DESC-500", "Descaler 500 ml", "Supplies", 350, 990, 15, 40, 1, 22, 4],
  ["MUG-STONE-WH", "Stoneware mug, white", "Merch", 450, 1600, 12, 36, 2, 41, 5],
  ["MUG-STONE-BK", "Stoneware mug, black", "Merch", 450, 1600, 12, 36, 2, 7, 5],
  ["TOTE-CANVAS", "Canvas tote bag", "Merch", 380, 1500, 10, 30, 2, 25, 2],
];

const SALES_CUSTOMERS = ["Bean There Café", "The Daily Grind", "Copper Kettle", "Morning Ritual Co.", "Harbour Café"];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const me = "Alex Morgan";
  const supplierIds: string[] = [];
  for (const [name, email, lead] of SUPPLIERS) {
    const [s] = await tx`insert into sp_suppliers (workspace_id, name, email, lead_days) values (${ws.workspaceId}, ${name}, ${email}, ${lead}) returning id`;
    supplierIds.push(s.id as string);
  }
  const [main] = await tx`insert into sp_locations (workspace_id, name, position) values (${ws.workspaceId}, 'Main store', 0) returning id`;
  const [wh] = await tx`insert into sp_locations (workspace_id, name, position) values (${ws.workspaceId}, 'Warehouse', 1) returning id`;
  const ids: string[] = [];
  const day = 86400_000;
  const now = Date.now();
  for (const [i, [sku, name, cat, cost, price, rp, rq, sup, stock, perWeek]] of PRODUCTS.entries()) {
    const [p] = await tx`insert into sp_products (workspace_id, sku, name, category, cost_cents, price_cents, reorder_point, reorder_qty, supplier_id, created_at, barcode)
      values (${ws.workspaceId}, ${sku}, ${name}, ${cat}, ${cost}, ${price}, ${rp}, ${rq}, ${supplierIds[sup]!}, ${new Date(now - 75 * day)},
        ${ean13(`50601234${String(i + 1).padStart(4, "0")}`)}) returning id`;
    ids.push(p.id as string);
    // History: starting stock 10 weeks ago, sales every 7 days (one per week, so the demand trend reads steady),
    // one restock 3 weeks ago, ending at today's stock. The restock is at most 3 weeks of sales, so stock never goes below zero.
    const sold = perWeek * 10;
    const restock = Math.min(rq, perWeek * 3);
    const initial = stock + sold - restock;
    await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
      values (${ws.workspaceId}, ${p.id}, ${main!.id}, ${initial}, 'initial', 'Opening count', ${me}, ${new Date(now - 72 * day)})`;
    if (restock > 0) {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
        values (${ws.workspaceId}, ${p.id}, ${main!.id}, ${restock}, 'receive', 'Restock', ${me}, ${new Date(now - 21 * day)})`;
    }
    for (let w = 0; w < 10; w++) {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
        values (${ws.workspaceId}, ${p.id}, ${main!.id}, ${-perWeek}, 'ship', 'Weekly sales', ${me}, ${new Date(now - (66 - w * 7) * day)})`;
    }
  }
  // One damaged-goods adjustment so the history shows every kind.
  await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
    values (${ws.workspaceId}, ${ids[14]!}, ${main!.id}, ${-2}, 'adjust', 'Damaged in storage', ${me}, ${new Date(now - 3 * day)})`;
  await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
    values (${ws.workspaceId}, ${ids[14]!}, ${main!.id}, ${2}, 'adjust', 'Count correction', ${me}, ${new Date(now - 2 * day)})`;

  // Purchase orders: one on its way, one draft.
  const po = async (number: number, status: "draft" | "open", sup: number, lines: [number, number][], daysAgo: number, expectIn: number) => {
    const [o] = await tx`insert into sp_orders (workspace_id, kind, number, status, supplier_id, location_id, created_at, opened_at, expected_on)
      values (${ws.workspaceId}, 'purchase', ${number}, ${status}, ${supplierIds[sup]!}, ${main!.id}, ${new Date(now - daysAgo * day)},
        ${status === "open" ? new Date(now - daysAgo * day) : null}, ${new Date(now + expectIn * day).toISOString().slice(0, 10)})
      returning id`;
    for (const [pi, qty] of lines) {
      await tx`insert into sp_order_lines (order_id, workspace_id, product_id, qty, unit_cents)
        values (${o.id}, ${ws.workspaceId}, ${ids[pi]!}, ${qty}, ${PRODUCTS[pi]![3]})`;
    }
  };
  await po(1001, "open", 0, [[2, 50], [4, 20]], 2, 3);
  await po(1002, "draft", 2, [[14, 36]], 0, 20);

  // Sales orders: two waiting to ship.
  const so = async (number: number, customer: string, lines: [number, number][], daysAgo: number) => {
    const [o] = await tx`insert into sp_orders (workspace_id, kind, number, status, customer, location_id, created_at, opened_at)
      values (${ws.workspaceId}, 'sales', ${number}, 'open', ${customer}, ${main!.id}, ${new Date(now - daysAgo * day)}, ${new Date(now - daysAgo * day)}) returning id`;
    for (const [pi, qty] of lines) {
      await tx`insert into sp_order_lines (order_id, workspace_id, product_id, qty, unit_cents)
        values (${o.id}, ${ws.workspaceId}, ${ids[pi]!}, ${qty}, ${PRODUCTS[pi]![4]})`;
    }
  };
  await so(5001, SALES_CUSTOMERS[0]!, [[0, 6], [10, 10], [13, 12]], 1);
  await so(5002, SALES_CUSTOMERS[1]!, [[1, 8], [4, 2]], 0);

  // Back stock lives in the warehouse: one transfer out of the store.
  const [tr] = await tx`insert into sp_transfers (workspace_id, number, from_location, to_location, note, user_name, created_at)
    values (${ws.workspaceId}, 101, ${main!.id}, ${wh!.id}, 'Overflow to the back room', ${me}, ${new Date(now - 4 * day)}) returning id`;
  for (const [pi, qty] of [[3, 30], [11, 30], [13, 15]] as const) {
    await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, transfer_id, user_name, created_at)
      values (${ws.workspaceId}, ${ids[pi]!}, ${main!.id}, ${-qty}, 'transfer', 'TR-101', ${tr!.id}, ${me}, ${new Date(now - 4 * day)}),
             (${ws.workspaceId}, ${ids[pi]!}, ${wh!.id}, ${qty}, 'transfer', 'TR-101', ${tr!.id}, ${me}, ${new Date(now - 4 * day)})`;
  }
  // Batches: beans and descaler carry lot codes with expiry dates (one lot is close, one has expired).
  const iso = (d: number) => new Date(now + d * day).toISOString().slice(0, 10);
  for (const [pi, code, exp] of [[0, "ETH-2611", 25], [3, "KEN-2610", 12], [12, "DSC-2603", -2]] as const) {
    const [b] = await tx`insert into sp_batches (workspace_id, product_id, code, expires_on) values (${ws.workspaceId}, ${ids[pi]!}, ${code}, ${iso(exp)}) returning id`;
    await tx`update sp_movements set batch_id = ${b!.id} where product_id = ${ids[pi]!}`;
  }
  await tx`update sp_order_lines set batch_code = 'DEC-2611', expires_on = ${iso(200)}
    where product_id = ${ids[4]!} and order_id = (select id from sp_orders where workspace_id = ${ws.workspaceId} and kind = 'purchase' and number = 1001)`;

  // Past purchase orders, so supplier performance has real history (BrewTech is often late).
  const past: [number, number, number, number, number, [number, number][]][] = [
    [990, 0, 60, 55, 55, [[0, 40]]], [991, 0, 40, 35, 36, [[1, 40]]], [992, 0, 26, 21, 21, [[2, 50]]],
    [993, 1, 70, 58, 59, [[10, 120]]], [994, 1, 45, 33, 27, [[6, 8]]], [995, 1, 30, 18, 14, [[9, 24]]],
  ];
  for (const [number, sup, opened, expected, done, lines] of past) {
    const [o] = await tx`insert into sp_orders (workspace_id, kind, number, status, supplier_id, location_id, created_at, opened_at, expected_on, done_at)
      values (${ws.workspaceId}, 'purchase', ${number}, 'done', ${supplierIds[sup]!}, ${main!.id}, ${new Date(now - opened * day)},
        ${new Date(now - opened * day)}, ${iso(-expected)}, ${new Date(now - done * day)}) returning id`;
    for (const [pi, qty] of lines) {
      await tx`insert into sp_order_lines (order_id, workspace_id, product_id, qty, unit_cents) values (${o!.id}, ${ws.workspaceId}, ${ids[pi]!}, ${qty}, ${PRODUCTS[pi]![3]})`;
    }
  }

  // A big breakage that the alerts should notice.
  await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
    values (${ws.workspaceId}, ${ids[13]!}, ${main!.id}, -9, 'adjust', 'Broken in transit', ${me}, ${new Date(now - 2 * day)})`;

  // A customer brought back a grinder in good condition.
  await tx`insert into sp_returns (workspace_id, product_id, location_id, qty, condition, reason, customer, user_name, created_at)
    values (${ws.workspaceId}, ${ids[5]!}, ${main!.id}, 1, 'restock', 'Changed their mind, unopened', 'Copper Kettle', ${me}, ${new Date(now - 1 * day)})`;
  await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
    values (${ws.workspaceId}, ${ids[5]!}, ${main!.id}, 1, 'return', 'Return: Changed their mind, unopened', ${me}, ${new Date(now - 1 * day)})`;

  // G10: a T-shirt sold in three sizes. Each size is its own SKU with its own stock and sales;
  // M is taking off, S is fading, L holds steady, so the Demand screen shows each trend.
  const [tee] = await tx`insert into sp_products (workspace_id, sku, name, category, cost_cents, price_cents, reorder_point, reorder_qty, supplier_id, created_at)
    values (${ws.workspaceId}, 'TEE-BARISTA', 'Barista T-shirt', 'Merch', 650, 2400, 6, 24, ${supplierIds[2]!}, ${new Date(now - 75 * day)}) returning id`;
  const sizes: [string, number, number[]][] = [
    ["S", 9, [6, 6, 5, 6, 5, 6, 3, 3, 2, 3]],
    ["M", 14, [2, 2, 3, 2, 3, 2, 5, 6, 6, 7]],
    ["L", 12, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]],
  ];
  for (const [i, [size, left, weekly]] of sizes.entries()) {
    const [v] = await tx`insert into sp_products (workspace_id, sku, name, category, cost_cents, price_cents, reorder_point, reorder_qty, supplier_id, parent_id, options, barcode, created_at)
      values (${ws.workspaceId}, ${`TEE-BARISTA-${size}`}, ${`Barista T-shirt · ${size}`}, 'Merch', 650, 2400, 6, 24, ${supplierIds[2]!}, ${tee!.id},
        ${tx.json({ Size: size })}, ${ean13(`50601235${String(i + 1).padStart(4, "0")}`)}, ${new Date(now - 75 * day + i * 1000)}) returning id`;
    const total = weekly.reduce((a, b) => a + b, 0);
    await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
      values (${ws.workspaceId}, ${v!.id}, ${main!.id}, ${left + total}, 'initial', 'Opening count', ${me}, ${new Date(now - 72 * day)})`;
    for (const [w, qty] of weekly.entries()) {
      await tx`insert into sp_movements (workspace_id, product_id, location_id, qty, kind, reason, user_name, created_at)
        values (${ws.workspaceId}, ${v!.id}, ${main!.id}, ${-qty}, 'ship', 'Weekly sales', ${me}, ${new Date(now - (66 - w * 7) * day)})`;
    }
  }
}
