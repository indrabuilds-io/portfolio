import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { backup, restore, restoreOrder, type Query } from "../src/backup.ts";

const SCHEMA = `
  create table ws (id uuid primary key default gen_random_uuid(), name text not null);
  create table inv (
    id uuid primary key default gen_random_uuid(),
    ws_id uuid not null references ws(id) on delete cascade,
    related_id uuid references inv(id),
    tags text[] not null default '{}',
    meta jsonb not null default '{}',
    total numeric(10,2) not null,
    file bytea,
    created_at timestamptz not null default now(),
    body text not null default '',
    tsv tsvector generated always as (to_tsvector('english', body)) stored
  );
  create table audit (id bigserial primary key, inv_id uuid references inv(id) on delete cascade, action text not null);
`;
const asQuery = (db: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Query =>
  async (t, p) => (await db.query(t, p)).rows as Record<string, unknown>[];

describe("backup and restore", () => {
  it("orders parents before children and refuses loops", () => {
    expect(restoreOrder([{ name: "b", parents: ["a"] }, { name: "c", parents: ["b", "a"] }, { name: "a", parents: [] }])).toEqual(["a", "b", "c"]);
    expect(() => restoreOrder([{ name: "a", parents: ["b"] }, { name: "b", parents: ["a"] }])).toThrow(/loop/);
  });

  it("round-trips every column type into a fresh database (restore test)", async () => {
    const src = await PGlite.create();
    await src.exec(SCHEMA);
    const [w] = (await src.query<{ id: string }>(`insert into ws (name) values ('Acme') returning id`)).rows;
    const [a] = (await src.query<{ id: string }>(`insert into inv (ws_id, tags, meta, total, file, body, created_at)
      values ($1, '{x,y}', '{"k":[1,2]}', 12.5, '\\x0102ff', 'late payment reminder', '2026-01-02T03:04:05Z') returning id`, [w!.id])).rows;
    await src.query(`insert into inv (ws_id, related_id, total) values ($1, $2, 3)`, [w!.id, a!.id]);
    await src.query(`insert into audit (inv_id, action) values ($1, 'made'), ($1, 'sent')`, [a!.id]);
    const file = await backup(asQuery(src));
    expect(file.tables.map((t) => t.name)).toEqual(["ws", "inv", "audit"]);

    const dst = await PGlite.create();
    await dst.exec(SCHEMA);
    const res = await dst.transaction((tx) => restore(asQuery(tx), JSON.parse(JSON.stringify(file))));
    expect(res).toEqual({ tables: 3, rows: 5 });
    const dump = async (db: PGlite) => (await db.query(`select i.tags, i.meta, i.total::text, encode(i.file, 'hex') as file, i.created_at, i.tsv::text,
      (select count(*) from inv r where r.related_id = i.id)::int as children from inv i order by i.total`)).rows;
    expect(await dump(dst)).toEqual(await dump(src));
    // Serial counter continues after the restored ids.
    const [next] = (await dst.query<{ id: string }>(`insert into audit (action) values ('after') returning id`)).rows;
    expect(Number(next!.id)).toBe(3);
    // Restoring twice is refused instead of duplicating rows.
    await expect(dst.transaction((tx) => restore(asQuery(tx), file))).rejects.toThrow(/already has rows/);
    await src.close(); await dst.close();
  }, 30_000);
});
