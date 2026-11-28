import "server-only";
import type { Sql } from "@p10/core/db.ts";
import type { Table } from "./csv.ts";

// Deterministic "random" so every demo gets the same messy data.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const FIRST = ["Ana", "Ben", "Chloé", "David", "Emma", "Farah", "Gus", "Hannah", "Ivan", "Jia", "Kenji", "Lucía", "Marco", "Noah", "Olivia", "Priya", "Ravi", "Sofia", "Tom", "Yara"];
const LAST = ["Lopez", "Carter", "Martin", "Okafor", "Johansson", "Haddad", "Becker", "Lee", "Petrov", "Wang", "Sato", "Fernández", "Bianchi", "Williams", "Brown", "Shah", "Patel", "Rossi", "Becker", "Nasser"];
const CITIES = ["London", "Berlin", "Madrid", "Paris", "Mumbai", "Toronto", "Sydney", "Lagos", "Tokyo", "Milan"];
const PLANS = ["Free", "Pro", "Team"];

/** A customer list with the problems real exports have: spaces, caps, mixed dates, "$1,200", duplicates, bad emails, blanks. */
export function messyCustomers(): Table {
  const r = rng(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const rows: string[][] = [];
  for (let i = 0; i < 64; i++) {
    const first = pick(FIRST), last = pick(LAST);
    let name = `${first} ${last}`;
    let email = `${first.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}.${last.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}${i}@example.com`;
    const d = new Date(Date.UTC(2024, 0, 1) + Math.floor(r() * 640) * 86400_000);
    const [y, m, dd] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
    const formats = [`${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`, `${dd}/${m}/${y}`, `${dd} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`];
    let joined = formats[i % 3]!;
    const spendN = Math.round(r() * 4000 * 100) / 100;
    let spend = i % 4 === 0 ? `$${spendN.toLocaleString("en-US")}` : String(spendN);
    let city = pick(CITIES);
    if (i % 7 === 0) name = `  ${name.toUpperCase()} `;
    if (i % 9 === 0) name = name.toLowerCase();
    if (i % 5 === 0) email = email.toUpperCase();
    if (i % 11 === 0) email = email.replace("@", " at ");
    if (i % 13 === 0) email = "";
    if (i % 6 === 0) city = ` ${city.toLowerCase()}`;
    if (i % 17 === 0) spend = `(${spendN})`;
    if (i === 30) joined = "31/02/2024"; // impossible date stays flagged
    rows.push([String(1000 + i), name, email, city, pick(PLANS), joined, spend]);
    if (i % 10 === 3) rows.push([...rows.at(-1)!]); // exact duplicate
    if (i === 20 || i === 41) rows.push(["", "", "", "", "", "", ""]);
  }
  return { headers: ["Customer ID", "Name", "Email", "City", "Plan", "Joined", "Lifetime spend"], rows };
}

/** An order export from a European system: comma decimals and Excel date numbers. */
export function euroOrders(): Table {
  const r = rng(7);
  const rows: string[][] = [];
  for (let i = 0; i < 40; i++) {
    const serial = 45292 + Math.floor(r() * 300); // 2024 dates as Excel numbers
    const amount = (Math.round(r() * 250000) / 100).toFixed(2).replace(".", ",");
    const big = Number(amount.replace(",", ".")) >= 1000 ? amount.replace(/^(\d+)(\d{3}),/, "$1.$2,") : amount;
    rows.push([`SO-${7000 + i}`, String(serial), `€ ${big}`, ["paid", "PAID", "Pending", "refunded"][i % 4]!, i % 8 === 0 ? "" : `SKU-${100 + (i % 12)}`]);
  }
  return { headers: ["Order", "Order date", "Total", "Status", "SKU"], rows };
}

/** The steps a person would save after cleaning the customer list once. */
export const CUSTOMER_RECIPE = [
  { op: "trim", col: null }, { op: "drop_empty_rows" }, { op: "dedupe", cols: null },
  { op: "case", col: "Name", mode: "title" }, { op: "case", col: "Email", mode: "lower" },
  { op: "date", col: "Joined", order: "dmy" }, { op: "number", col: "Lifetime spend", decimal: "dot" },
  { op: "rule", col: "Email", rule: "email" },
];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const c = messyCustomers();
  // Next month's export: same system, but "name" is lowercase and there is no spend column.
  const april = { headers: ["Customer ID", "name", "Email", "City", "Plan", "Joined"], rows: c.rows.slice(20, 48).map((r) => r.slice(0, 6)) };
  await tx`insert into dc_datasets (workspace_id, name, file_name, headers, rows, created_at, updated_at)
    values (${ws.workspaceId}, 'New sign-ups (April)', 'signups-april.csv', ${tx.json(april.headers)}, ${tx.json(april.rows)},
      ${new Date(Date.now() - 2 * 3600_000)}, ${new Date(Date.now() - 2 * 3600_000)})`;
  await tx`insert into dc_recipes (workspace_id, name, steps, headers, created_at)
    values (${ws.workspaceId}, 'Customer export clean-up', ${tx.json(CUSTOMER_RECIPE)}, ${tx.json(c.headers)}, ${new Date(Date.now() - 5 * 86400_000)})`;
  const o = euroOrders();
  const now = Date.now();
  await tx`insert into dc_datasets (workspace_id, name, file_name, headers, rows, created_at, updated_at)
    values (${ws.workspaceId}, 'Customer list', 'customers-export.csv', ${tx.json(c.headers)}, ${tx.json(c.rows)},
      ${new Date(now - 3600_000)}, ${new Date(now - 3600_000)})`;
  await tx`insert into dc_datasets (workspace_id, name, file_name, headers, rows, steps, created_at, updated_at)
    values (${ws.workspaceId}, 'EU orders', 'orders-q3.xlsx', ${tx.json(o.headers)}, ${tx.json(o.rows)},
      ${tx.json([{ op: "trim", col: null }])}, ${new Date(now - 86400_000)}, ${new Date(now - 86400_000)})`;

  // G11: processing history, so the History screen shows how each dataset got to where it is.
  const ds = await tx`select id, name, file_name, jsonb_array_length(rows)::int as n, jsonb_array_length(headers)::int as c, created_at from dc_datasets where workspace_id = ${ws.workspaceId}`;
  for (const d of ds) {
    await tx`insert into dc_history (workspace_id, dataset_id, kind, detail, user_name, steps, rows_after, created_at)
      values (${ws.workspaceId}, ${d.id}, 'upload', ${`${d.file_name} · ${d.n} rows, ${d.c} columns`}, 'Alex Morgan', ${tx.json([])}, ${d.n}, ${d.created_at})`;
    if (d.name === "EU orders") {
      await tx`insert into dc_history (workspace_id, dataset_id, kind, detail, user_name, steps, rows_after, created_at)
        values (${ws.workspaceId}, ${d.id}, 'step', 'Trim spaces in every column', 'Alex Morgan', ${tx.json([{ op: "trim", col: null }])}, ${d.n},
          ${new Date(new Date(d.created_at as Date).getTime() + 4 * 60_000)})`;
    }
  }
}
