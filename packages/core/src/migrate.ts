import "server-only";
import { CORE_MIGRATIONS as CORE } from "./core-migrations.ts";
import { sql } from "./db.ts";

export type Migration = { id: string; up: string };

const g = globalThis as unknown as { __p10migrated?: Map<string, Promise<void>> };

/** Runs core + app migrations once per process. Safe to call on every request. */
export function ensureSchema(app: string, migrations: Migration[]): Promise<void> {
  g.__p10migrated ??= new Map();
  let p = g.__p10migrated.get(app);
  if (!p) {
    p = run(app, migrations).catch((e) => {
      g.__p10migrated!.delete(app);
      throw e;
    });
    g.__p10migrated.set(app, p);
  }
  return p;
}

async function run(app: string, migrations: Migration[]) {
  const db = sql();
  await db.unsafe(`create table if not exists core_migrations (
    app text not null, id text not null, run_at timestamptz not null default now(),
    primary key (app, id))`);
  const done = new Set(
    (await db`select app, id from core_migrations where app in ('core', ${app})`).map(
      (r) => `${r.app}:${r.id}`,
    ),
  );
  const todo = [
    ...CORE.map((m) => ({ ...m, owner: "core" })),
    ...migrations.map((m) => ({ ...m, owner: app })),
  ];
  for (const m of todo) {
    if (done.has(`${m.owner}:${m.id}`)) continue;
    await db.begin(async (tx) => {
      await tx.unsafe(m.up);
      await tx`insert into core_migrations (app, id) values (${m.owner}, ${m.id}) on conflict do nothing`;
    });
  }
}
