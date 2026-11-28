import type { Migration } from "@p10/core/migrate.ts";

export const PRIORITIES = ["low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const migrations: Migration[] = [
  {
    id: "001-boards",
    up: `
      create table tb_projects (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        description text not null default '',
        color text not null default '#7c5cff',
        created_at timestamptz not null default now()
      );
      create index tb_projects_ws on tb_projects(workspace_id);

      create table tb_columns (
        id uuid primary key default gen_random_uuid(),
        project_id uuid not null references tb_projects(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        position integer not null,
        is_done boolean not null default false
      );
      create index tb_columns_project on tb_columns(project_id, position);

      create table tb_tasks (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references tb_projects(id) on delete cascade,
        column_id uuid not null references tb_columns(id) on delete cascade,
        title text not null,
        description text not null default '',
        assignee_id uuid references core_users(id) on delete set null,
        due_date date,
        priority text not null default 'medium' check (priority in ('low','medium','high')),
        labels text[] not null default '{}',
        position double precision not null,
        created_by uuid references core_users(id) on delete set null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        completed_at timestamptz
      );
      create index tb_tasks_column on tb_tasks(column_id, position);
      create index tb_tasks_assignee on tb_tasks(workspace_id, assignee_id);

      create table tb_checks (
        id uuid primary key default gen_random_uuid(),
        task_id uuid not null references tb_tasks(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        text text not null,
        done boolean not null default false,
        position integer not null
      );
      create index tb_checks_task on tb_checks(task_id, position);

      create table tb_comments (
        id bigserial primary key,
        task_id uuid not null references tb_tasks(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        author_id uuid references core_users(id) on delete set null,
        author_name text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
      create index tb_comments_task on tb_comments(task_id, created_at);

      create table tb_activity (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid references tb_projects(id) on delete cascade,
        task_id uuid references tb_tasks(id) on delete set null,
        user_name text not null,
        text text not null,
        created_at timestamptz not null default now()
      );
      create index tb_activity_ws on tb_activity(workspace_id, created_at desc);
    `,
  },
  {
    // T1: milestones and task dependencies ("blocked by").
    id: "002-milestones-deps",
    up: `
      create table tb_milestones (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references tb_projects(id) on delete cascade,
        name text not null,
        due_date date,
        created_at timestamptz not null default now()
      );
      create index tb_milestones_project on tb_milestones(project_id, due_date);
      alter table tb_tasks add column milestone_id uuid references tb_milestones(id) on delete set null;

      create table tb_deps (
        task_id uuid not null references tb_tasks(id) on delete cascade,
        blocked_by_id uuid not null references tb_tasks(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        created_at timestamptz not null default now(),
        primary key (task_id, blocked_by_id),
        check (task_id <> blocked_by_id)
      );
      create index tb_deps_blocker on tb_deps(blocked_by_id);
    `,
  },
  {
    // T3: repeating tasks, attachments, notifications (mentions, assignments) and saved templates.
    id: "003-collab",
    up: `
      alter table tb_tasks add column repeat text not null default 'none'
        check (repeat in ('none','daily','weekdays','weekly','monthly'));

      create table tb_attachments (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        task_id uuid not null references tb_tasks(id) on delete cascade,
        name text not null,
        mime text not null,
        size_bytes integer not null,
        storage_key text not null,
        uploaded_by text not null,
        created_at timestamptz not null default now()
      );
      create index tb_attachments_task on tb_attachments(task_id, created_at);

      create table tb_notifications (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        task_id uuid references tb_tasks(id) on delete cascade,
        project_id uuid references tb_projects(id) on delete cascade,
        kind text not null check (kind in ('mention','assigned')),
        body text not null,
        created_at timestamptz not null default now(),
        read_at timestamptz
      );
      create index tb_notifications_user on tb_notifications(user_id, read_at, created_at desc);

      create table tb_templates (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        data jsonb not null,
        created_at timestamptz not null default now()
      );
    `,
  },
  {
    // G7: project goals, cycles (sprints), and automation rules ("when a task moves to a column, then …").
    id: "004-g7",
    up: `
      create table if not exists tb_goals (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references tb_projects(id) on delete cascade,
        title text not null,
        target_date date,
        created_at timestamptz not null default now()
      );
      create table if not exists tb_cycles (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references tb_projects(id) on delete cascade,
        name text not null,
        starts_on date not null,
        ends_on date not null,
        created_at timestamptz not null default now(),
        check (ends_on >= starts_on)
      );
      alter table tb_tasks add column if not exists goal_id uuid references tb_goals(id) on delete set null;
      alter table tb_tasks add column if not exists cycle_id uuid references tb_cycles(id) on delete set null;
      create table if not exists tb_rules (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        project_id uuid not null references tb_projects(id) on delete cascade,
        column_id uuid not null references tb_columns(id) on delete cascade,
        action text not null check (action in ('assign','priority','label')),
        value text not null,
        created_at timestamptz not null default now()
      );
      create index if not exists tb_rules_column on tb_rules(column_id);
    `,
  },
];
