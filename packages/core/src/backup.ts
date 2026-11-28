/**
 * Logical backup and restore of one database (every table in the current schema) as one JSON file.
 * Works on any PostgreSQL, including ones where the app role is not a superuser (Supabase):
 *  - tables are restored parents-first (foreign keys read from pg_constraint);
 *  - a table that points at itself (e.g. invoice → related invoice) is restored in two passes;
 *  - generated columns (full-text vectors) are skipped and rebuilt by PostgreSQL.
 * Postgres itself converts the JSON back to each column's type (json_populate_recordset), so dates, jsonb,
 * arrays and bytes survive the round trip. Used by scripts/backup.mjs; tested in tests/backup.test.ts.
 */
export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
export type Backup = { format: "p10-backup-1"; created_at: string; tables: { name: string; rows: unknown[] }[] };

type Meta = { name: string; columns: string[]; parents: string[]; selfCols: string[] };

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`unexpected name: ${s}`);
  return `"${s}"`;
};

async function tableMeta(q: Query): Promise<Meta[]> {
  const tables = await q(`select table_name from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE' order by table_name`);
  const cols = await q(`select table_name, column_name from information_schema.columns
    where table_schema = current_schema() and is_generated = 'NEVER' and generation_expression is null order by table_name, ordinal_position`);
  const fks = await q(`select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
      (select array_agg(a.attname::text) from unnest(c.conkey) k join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k) as cols
    from pg_constraint c where c.contype = 'f' and c.connamespace = current_schema()::regnamespace`);
  return tables.map((t) => {
    const name = String(t.table_name);
    const mine = fks.filter((f) => String(f.child).replace(/"/g, "") === name);
    return {
      name,
      columns: cols.filter((c) => c.table_name === name).map((c) => String(c.column_name)),
      parents: [...new Set(mine.map((f) => String(f.parent).replace(/"/g, "")).filter((p) => p !== name))],
      selfCols: mine.filter((f) => String(f.parent).replace(/"/g, "") === name).flatMap((f) => f.cols as string[]),
    };
  });
}

/** Parents before children. Pure, unit tested. */
export function restoreOrder(tables: { name: string; parents: string[] }[]): string[] {
  const out: string[] = [];
  const state = new Map<string, "doing" | "done">();
  const byName = new Map(tables.map((t) => [t.name, t]));
  const visit = (n: string) => {
    if (state.get(n) === "done" || !byName.has(n)) return;
    if (state.get(n) === "doing") throw new Error(`foreign keys form a loop at ${n}`);
    state.set(n, "doing");
    for (const p of byName.get(n)!.parents) visit(p);
    state.set(n, "done");
    out.push(n);
  };
  for (const t of [...tables].sort((a, b) => a.name.localeCompare(b.name))) visit(t.name);
  return out;
}

export async function backup(q: Query): Promise<Backup> {
  const meta = await tableMeta(q);
  const tables: Backup["tables"] = [];
  for (const name of restoreOrder(meta)) {
    const [r] = await q(`select coalesce(json_agg(t), '[]'::json) as rows from ${ident(name)} t`);
    tables.push({ name, rows: (typeof r!.rows === "string" ? JSON.parse(r!.rows) : r!.rows) as unknown[] });
  }
  return { format: "p10-backup-1", created_at: new Date().toISOString(), tables };
}

/**
 * Restores into a database that already has the schema (start the apps once so migrations run) and no rows yet.
 * `q` must run inside one transaction so a failed restore changes nothing.
 */
export async function restore(q: Query, b: Backup): Promise<{ tables: number; rows: number }> {
  if (b.format !== "p10-backup-1") throw new Error("not a p10 backup file");
  const meta = new Map((await tableMeta(q)).map((m) => [m.name, m]));
  let rows = 0;
  for (const t of b.tables) {
    const m = meta.get(t.name);
    if (!m) throw new Error(`table ${t.name} does not exist here: run the app once so its migrations create it`);
    if (!t.rows.length) continue;
    const [has] = await q(`select exists (select 1 from ${ident(t.name)}) as x`);
    if (has!.x) throw new Error(`table ${t.name} already has rows: restore into an empty database`);
    const cols = m.columns.map(ident).join(", ");
    const pick = m.columns.map((c) => (m.selfCols.includes(c) ? `null as ${ident(c)}` : `j.${ident(c)}`)).join(", ");
    await q(`insert into ${ident(t.name)} (${cols}) select ${pick} from json_populate_recordset(null::${ident(t.name)}, $1::json) j`, [JSON.stringify(t.rows)]);
    if (m.selfCols.length) {
      const set = m.selfCols.map((c) => `${ident(c)} = j.${ident(c)}`).join(", ");
      await q(`update ${ident(t.name)} t set ${set} from json_populate_recordset(null::${ident(t.name)}, $1::json) j where t.id = j.id`, [JSON.stringify(t.rows)]);
    }
    // Keep serial counters ahead of restored ids (bigserial columns such as core_audit.id).
    const seqs = await q(`select column_name, pg_get_serial_sequence($1, column_name) as seq from information_schema.columns
      where table_schema = current_schema() and table_name = $2 and column_default like 'nextval(%'`, [t.name, t.name]);
    for (const s of seqs) if (s.seq) await q(`select setval($1, (select coalesce(max(${ident(String(s.column_name))}), 0) + 1 from ${ident(t.name)}), false)`, [s.seq]);
    rows += t.rows.length;
  }
  return { tables: b.tables.length, rows };
}
