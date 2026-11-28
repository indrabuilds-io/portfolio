import type { Migration } from "@p10/core/migrate.ts";

export const migrations: Migration[] = [
  {
    id: "001-datasets",
    up: `
      create table dc_datasets (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        file_name text not null,
        headers jsonb not null,
        rows jsonb not null,
        steps jsonb not null default '[]',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index dc_datasets_ws on dc_datasets(workspace_id, updated_at desc);
    `,
  },
  {
    id: "002-recipes",
    up: `
      create table dc_recipes (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        steps jsonb not null,
        headers jsonb not null,
        created_at timestamptz not null default now()
      );
      create index dc_recipes_ws on dc_recipes(workspace_id, created_at desc);
    `,
  },
  {
    // G11: timestamped processing history (each entry keeps the recipe as it was, so it can be restored) and upload parts.
    id: "003-history-chunks",
    up: `
      create table dc_history (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        dataset_id uuid not null references dc_datasets(id) on delete cascade,
        kind text not null,
        detail text not null default '',
        user_name text not null,
        steps jsonb not null,
        rows_after integer not null,
        created_at timestamptz not null default now()
      );
      create index dc_history_ds on dc_history(dataset_id, id desc);

      create table dc_upload_parts (
        upload_id uuid not null,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        idx integer not null check (idx >= 0),
        total integer not null check (total between 1 and 64),
        bytes bytea not null,
        created_at timestamptz not null default now(),
        primary key (upload_id, idx)
      );
      create index dc_upload_parts_ws on dc_upload_parts(workspace_id, created_at);
    `,
  },
];
