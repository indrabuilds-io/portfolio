import type { Migration } from "@p10/core/migrate.ts";

export type FormStatus = "draft" | "published" | "closed";

export const migrations: Migration[] = [
  {
    id: "001-forms",
    up: `
      create table ff_forms (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        title text not null,
        description text not null default '',
        thank_you text not null default 'Thanks! Your answers were sent.',
        status text not null default 'draft' check (status in ('draft','published','closed')),
        token text not null unique,
        fields jsonb not null default '[]',
        views integer not null default 0,
        next_number integer not null default 1,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index ff_forms_ws on ff_forms(workspace_id, updated_at desc);

      create table ff_submissions (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        form_id uuid not null references ff_forms(id) on delete cascade,
        number integer not null,
        answers jsonb not null,
        created_at timestamptz not null default now(),
        unique (form_id, number)
      );
      create index ff_submissions_form on ff_submissions(form_id, created_at desc);
    `,
  },
  {
    // AI summaries are saved, so the same answers are never sent to the AI twice.
    id: "002-summaries",
    up: `
      create table ff_summaries (
        form_id uuid not null references ff_forms(id) on delete cascade,
        field_id text not null,
        answers integer not null,
        result jsonb not null,
        created_at timestamptz not null default now(),
        primary key (form_id, field_id)
      );
    `,
  },
  {
    id: "003-files-webhooks-retention",
    up: `
      alter table ff_forms add column webhook_url text not null default '';
      alter table ff_forms add column webhook_secret text not null default '';
      alter table ff_forms add column notify_emails text[] not null default '{}';
      alter table ff_forms add column retention_days integer not null default 0 check (retention_days in (0, 30, 90, 180, 365));
      alter table ff_forms add column purged integer not null default 0;

      create table ff_files (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        form_id uuid not null references ff_forms(id) on delete cascade,
        submission_id uuid not null references ff_submissions(id) on delete cascade,
        field_id text not null,
        name text not null,
        mime text not null,
        size_bytes integer not null,
        storage_key text not null,
        created_at timestamptz not null default now()
      );
      create index ff_files_sub on ff_files(submission_id);

      create table ff_deliveries (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        form_id uuid not null references ff_forms(id) on delete cascade,
        submission_number integer,
        url text not null,
        status integer,
        ok boolean not null,
        error text not null default '',
        ms integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index ff_deliveries_form on ff_deliveries(form_id, created_at desc);

      -- Notification emails wait here until an email service is connected (no email account in the demo).
      create table ff_outbox (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        form_id uuid not null references ff_forms(id) on delete cascade,
        to_list text[] not null,
        subject text not null,
        body text not null,
        created_at timestamptz not null default now(),
        sent_at timestamptz
      );
      create index ff_outbox_form on ff_outbox(form_id, created_at desc);
    `,
  },
  {
    // G14a: private forms (password or signed-in members) and reusable groups of questions.
    id: "004-access-groups",
    up: `
      alter table ff_forms add column access text not null default 'public' check (access in ('public','password','members'));
      alter table ff_forms add column password_hash text not null default '';
      create table ff_groups (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        fields jsonb not null,
        created_at timestamptz not null default now(),
        unique (workspace_id, name)
      );
    `,
  },
  {
    // G14b: routing rules, a status pipeline with approvals, tags and a history per response.
    id: "005-routing-pipeline",
    up: `
      alter table ff_submissions add column status text not null default 'new' check (status in ('new','in_review','approved','rejected','done')),
        add column assignee_id uuid references core_users(id) on delete set null,
        add column tags text[] not null default '{}',
        add column submitted_by uuid references core_users(id) on delete set null;
      create index ff_submissions_status on ff_submissions(form_id, status);
      create table ff_routes (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        form_id uuid not null references ff_forms(id) on delete cascade,
        position integer not null default 0,
        rule jsonb not null,
        created_at timestamptz not null default now()
      );
      create index ff_routes_form on ff_routes(form_id, position);
      create table ff_response_events (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        submission_id uuid not null references ff_submissions(id) on delete cascade,
        actor text not null,
        kind text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
      create index ff_response_events_sub on ff_response_events(submission_id, id);
    `,
  },
];
