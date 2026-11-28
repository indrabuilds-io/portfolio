import type { Migration } from "@p10/core/migrate.ts";

export const migrations: Migration[] = [
  {
    id: "001-documents",
    up: `
      create table dd_folders (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        created_at timestamptz not null default now()
      );
      create index dd_folders_ws on dd_folders(workspace_id);

      create table dd_documents (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        folder_id uuid references dd_folders(id) on delete set null,
        title text not null,
        file_name text not null,
        mime text not null,
        size_bytes integer not null,
        pages integer not null default 1,
        storage_key text not null,
        content text not null default '',
        tags text[] not null default '{}',
        uploaded_by uuid references core_users(id) on delete set null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        tsv tsvector generated always as (
          setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
          setweight(to_tsvector('english', coalesce(content, '')), 'B')
        ) stored
      );
      create index dd_documents_ws on dd_documents(workspace_id, updated_at desc);
      create index dd_documents_tsv on dd_documents using gin(tsv);

      create table dd_chunks (
        id bigserial primary key,
        document_id uuid not null references dd_documents(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        idx integer not null,
        page integer not null,
        body text not null,
        tsv tsvector generated always as (to_tsvector('english', body)) stored
      );
      create index dd_chunks_doc on dd_chunks(document_id);
      create index dd_chunks_tsv on dd_chunks using gin(tsv);

      create table dd_activity (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid references core_users(id) on delete set null,
        document_id uuid references dd_documents(id) on delete set null,
        action text not null,
        detail text not null default '',
        created_at timestamptz not null default now()
      );
      create index dd_activity_ws on dd_activity(workspace_id, created_at desc);
    `,
  },
  {
    // Trash (restorable for 30 days), archive, per-person favorites and recently opened documents.
    id: "002-library",
    up: `
      alter table dd_documents add column trashed_at timestamptz;
      alter table dd_documents add column archived_at timestamptz;
      create index dd_documents_trash on dd_documents(workspace_id, trashed_at);

      create table dd_favorites (
        user_id uuid not null references core_users(id) on delete cascade,
        document_id uuid not null references dd_documents(id) on delete cascade,
        created_at timestamptz not null default now(),
        primary key (user_id, document_id)
      );

      create table dd_views (
        user_id uuid not null references core_users(id) on delete cascade,
        document_id uuid not null references dd_documents(id) on delete cascade,
        viewed_at timestamptz not null default now(),
        primary key (user_id, document_id)
      );
      create index dd_views_recent on dd_views(user_id, viewed_at desc);
    `,
  },
  {
    // Version history (every older file is kept) and duplicate detection by file fingerprint.
    id: "003-versions",
    up: `
      alter table dd_documents add column version integer not null default 1;
      alter table dd_documents add column version_note text not null default '';
      alter table dd_documents add column sha256 text;
      create index dd_documents_sha on dd_documents(workspace_id, sha256);

      create table dd_versions (
        id uuid primary key default gen_random_uuid(),
        document_id uuid not null references dd_documents(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        version integer not null,
        note text not null default '',
        file_name text not null,
        mime text not null,
        size_bytes integer not null,
        pages integer not null,
        storage_key text not null,
        sha256 text,
        uploaded_by uuid references core_users(id) on delete set null,
        created_at timestamptz not null,
        unique (document_id, version)
      );
    `,
  },
  {
    // AI insights (summary, category, key facts) saved per document version, so the AI is never paid twice for the same file.
    id: "004-insights",
    up: `
      create table dd_insights (
        document_id uuid primary key references dd_documents(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        version integer not null,
        source text not null,
        summary text not null,
        category text not null,
        facts jsonb not null default '[]',
        created_at timestamptz not null default now()
      );
    `,
  },
  {
    // Custom fields per document, and read-only share links that expire.
    id: "005-meta-shares",
    up: `
      alter table dd_documents add column meta jsonb not null default '{}';

      create table dd_shares (
        token text primary key,
        document_id uuid not null references dd_documents(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        created_by uuid references core_users(id) on delete set null,
        expires_at timestamptz not null,
        revoked_at timestamptz,
        views integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index dd_shares_doc on dd_shares(document_id);
    `,
  },
  {
    // G5: category on every document (built-in classifier at upload; insights can change it), folders that only owners
    // and admins can see, and how long the trash keeps documents.
    id: "006-g5",
    up: `
      alter table dd_documents add column if not exists category text;
      create index if not exists dd_documents_category on dd_documents(workspace_id, category);
      alter table dd_folders add column if not exists restricted boolean not null default false;
      create table if not exists dd_settings (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        trash_days int not null default 30 check (trash_days between 7 and 365)
      );
    `,
  },
];
