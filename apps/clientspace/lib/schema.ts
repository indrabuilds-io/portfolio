import type { Migration } from "@p10/core/migrate.ts";

export type ApprovalStatus = "pending" | "approved" | "changes";

export const migrations: Migration[] = [
  {
    id: "001-portal",
    up: `
      create table cs_clients (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        contact_name text not null,
        contact_email text not null,
        color text not null default '#0f766e',
        portal_token text not null unique,
        created_at timestamptz not null default now()
      );
      create index cs_clients_ws on cs_clients(workspace_id);

      create table cs_files (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        name text not null,
        mime text not null,
        size_bytes integer not null,
        storage_key text not null,
        from_client boolean not null default false,
        uploader_name text not null,
        created_at timestamptz not null default now()
      );
      create index cs_files_client on cs_files(client_id, created_at desc);

      create table cs_approvals (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        title text not null,
        description text not null default '',
        file_id uuid references cs_files(id) on delete set null,
        status text not null default 'pending' check (status in ('pending','approved','changes')),
        due_date date,
        version integer not null default 1,
        decided_by text,
        decided_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index cs_approvals_client on cs_approvals(client_id, created_at desc);

      create table cs_comments (
        id bigserial primary key,
        approval_id uuid not null references cs_approvals(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        from_client boolean not null,
        author_name text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
      create index cs_comments_approval on cs_comments(approval_id, created_at);

      create table cs_activity (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        actor text not null,
        from_client boolean not null default false,
        text text not null,
        created_at timestamptz not null default now()
      );
      create index cs_activity_client on cs_activity(client_id, created_at desc);
    `,
  },
  {
    // C1: Client Progress Hub (milestones), file requests, client tasks, link expiry, approval reminders.
    id: "002-hub",
    up: `
      alter table cs_clients add column portal_expires_at timestamptz, add column portal_expiry_days integer;
      alter table cs_approvals add column reminded_at timestamptz;

      create table cs_milestones (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        title text not null,
        due_date date,
        done_at timestamptz,
        position integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index cs_milestones_client on cs_milestones(client_id, position);

      create table cs_requests (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        title text not null,
        note text not null default '',
        due_date date,
        file_id uuid references cs_files(id) on delete set null,
        received_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index cs_requests_client on cs_requests(client_id, created_at);

      create table cs_tasks (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        title text not null,
        due_date date,
        done_at timestamptz,
        done_by text,
        created_at timestamptz not null default now()
      );
      create index cs_tasks_client on cs_tasks(client_id, created_at);
    `,
  },
  {
    // G8: several projects per client, agency brand, client onboarding, permissions (restricted clients, view-only portal).
    id: "003-g8",
    up: `
      create table cs_projects (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid not null references cs_clients(id) on delete cascade,
        name text not null,
        status text not null default 'active' check (status in ('active','done')),
        created_at timestamptz not null default now()
      );
      create index cs_projects_client on cs_projects(client_id, created_at);
      create unique index cs_projects_name on cs_projects(client_id, lower(name));
      alter table cs_approvals add column project_id uuid references cs_projects(id) on delete set null;
      alter table cs_milestones add column project_id uuid references cs_projects(id) on delete set null;
      alter table cs_requests add column project_id uuid references cs_projects(id) on delete set null;
      alter table cs_tasks add column project_id uuid references cs_projects(id) on delete set null;
      alter table cs_files add column project_id uuid references cs_projects(id) on delete set null;
      create table cs_brand (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        agency_name text not null default '',
        accent text not null default '#0f766e',
        logo_key text,
        logo_mime text,
        updated_at timestamptz not null default now()
      );
      alter table cs_clients add column restricted boolean not null default false,
        add column can_approve boolean not null default true,
        add column access_set boolean not null default false,
        add column shared_at timestamptz,
        add column welcomed_at timestamptz;
      create table cs_access (
        client_id uuid not null references cs_clients(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        primary key (client_id, user_id)
      );
    `,
  },
];
