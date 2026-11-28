import type { Migration } from "@p10/core/migrate.ts";

export const migrations: Migration[] = [
  {
    id: "001-bugs",
    up: `
      create table bb_projects (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        key text not null,
        color text not null default '#dc2626',
        report_token text not null unique,
        next_number integer not null default 1,
        created_at timestamptz not null default now(),
        unique (workspace_id, key)
      );

      create table bb_bugs (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references bb_projects(id) on delete cascade,
        number integer not null,
        title text not null,
        description text not null default '',
        steps text not null default '',
        expected text not null default '',
        actual text not null default '',
        environment text not null default '',
        priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
        status text not null default 'new' check (status in ('new','in_progress','fixed','closed')),
        resolution text check (resolution in ('fixed','wont_fix','duplicate','cannot_reproduce')),
        duplicate_of uuid references bb_bugs(id) on delete set null,
        assignee_id uuid references core_users(id) on delete set null,
        reporter_name text not null,
        reporter_email text not null default '',
        from_form boolean not null default false,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        closed_at timestamptz,
        unique (project_id, number)
      );
      create index bb_bugs_ws on bb_bugs(workspace_id, status, updated_at desc);
      create index bb_bugs_assignee on bb_bugs(workspace_id, assignee_id);

      create table bb_files (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        bug_id uuid not null references bb_bugs(id) on delete cascade,
        name text not null,
        mime text not null,
        size_bytes integer not null,
        storage_key text not null,
        uploader_name text not null,
        created_at timestamptz not null default now()
      );
      create index bb_files_bug on bb_files(bug_id, created_at);

      create table bb_events (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        bug_id uuid not null references bb_bugs(id) on delete cascade,
        actor text not null,
        kind text not null check (kind in ('created','comment','status','assign','priority','file')),
        body text not null,
        created_at timestamptz not null default now()
      );
      create index bb_events_bug on bb_events(bug_id, created_at, id);
    `,
  },
  {
    id: "002-severity-labels-releases",
    up: `
      alter table bb_bugs add column severity text not null default 'major' check (severity in ('blocker','major','minor','trivial'));
      alter table bb_bugs add column labels text[] not null default '{}';
      create table bb_releases (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references bb_projects(id) on delete cascade,
        version text not null,
        released_on date,
        created_at timestamptz not null default now(),
        unique (project_id, version)
      );
      create index bb_releases_ws on bb_releases(workspace_id, project_id);
      alter table bb_bugs add column found_in uuid references bb_releases(id) on delete set null;
      alter table bb_bugs add column fixed_in uuid references bb_releases(id) on delete set null;
      alter table bb_bugs add column regression boolean not null default false;
      alter table bb_events drop constraint bb_events_kind_check;
      alter table bb_events add constraint bb_events_kind_check
        check (kind in ('created','comment','status','assign','priority','file','severity','labels','release','regression'));
    `,
  },
  {
    // G13: page URL, pasted console/network evidence (secrets removed before saving), reproduction templates.
    id: "003-evidence-templates",
    up: `
      alter table bb_bugs add column page_url text not null default '',
        add column console_log text not null default '',
        add column network_log text not null default '';
      create table bb_templates (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid references bb_projects(id) on delete cascade,
        name text not null,
        steps text not null,
        expected text not null default '',
        actual text not null default '',
        environment text not null default '',
        created_at timestamptz not null default now()
      );
      create index bb_templates_ws on bb_templates(workspace_id, project_id);
    `,
  },
];
