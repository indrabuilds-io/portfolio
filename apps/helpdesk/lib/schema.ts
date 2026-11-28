import type { Migration } from "@p10/core/migrate.ts";

export const STATUSES = ["open", "pending", "solved", "closed"] as const;
export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export const migrations: Migration[] = [
  {
    id: "001-tickets",
    up: `
      create table hd_tickets (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        number integer not null,
        subject text not null,
        status text not null default 'open' check (status in ('open','pending','solved','closed')),
        priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
        channel text not null default 'web' check (channel in ('web','email','manual')),
        customer_name text not null,
        customer_email text not null,
        assignee_id uuid references core_users(id) on delete set null,
        tags text[] not null default '{}',
        public_token text not null unique,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        first_response_at timestamptz,
        solved_at timestamptz,
        unique (workspace_id, number)
      );
      create index hd_tickets_ws on hd_tickets(workspace_id, status, updated_at desc);

      create table hd_messages (
        id bigserial primary key,
        ticket_id uuid not null references hd_tickets(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        kind text not null check (kind in ('customer','reply','note','event')),
        author_id uuid references core_users(id) on delete set null,
        author_name text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
      create index hd_messages_ticket on hd_messages(ticket_id, created_at);

      create table hd_replies (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        title text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
    `,
  },
  {
    // Customer profiles (one per email per workspace) and file attachments on messages.
    id: "002-customers-files",
    up: `
      create table hd_customers (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        email text not null,
        name text not null,
        company text not null default '',
        notes text not null default '',
        created_at timestamptz not null default now(),
        unique (workspace_id, email)
      );
      insert into hd_customers (workspace_id, email, name, created_at)
        select distinct on (workspace_id, lower(customer_email)) workspace_id, lower(customer_email), customer_name, created_at
        from hd_tickets order by workspace_id, lower(customer_email), created_at;

      create table hd_attachments (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        ticket_id uuid not null references hd_tickets(id) on delete cascade,
        message_id bigint not null references hd_messages(id) on delete cascade,
        name text not null,
        mime text not null,
        size_bytes integer not null,
        storage_key text not null,
        created_at timestamptz not null default now()
      );
      create index hd_attachments_ticket on hd_attachments(ticket_id);
    `,
  },
  {
    // Knowledge base: articles for agents and the public help centre.
    id: "003-articles",
    up: `
      create table hd_articles (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        slug text not null,
        title text not null,
        category text not null default 'General',
        body text not null,
        published boolean not null default false,
        views integer not null default 0,
        helpful_yes integer not null default 0,
        helpful_no integer not null default 0,
        author_name text not null default '',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (workspace_id, slug)
      );
      create index hd_articles_ws on hd_articles(workspace_id, published, updated_at desc);
    `,
  },
  {
    // H3: escalation, reopen count, customer rating, cached ticket insights, in-app notifications.
    id: "004-insights-escalation-feedback",
    up: `
      alter table hd_tickets
        add column escalated_at timestamptz,
        add column reopened_count integer not null default 0,
        add column rating smallint check (rating between 1 and 5),
        add column rating_comment text not null default '',
        add column rated_at timestamptz;

      create table hd_insights (
        ticket_id uuid primary key references hd_tickets(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        message_count integer not null,
        data jsonb not null,
        created_at timestamptz not null default now()
      );

      create table hd_notifications (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        ticket_number integer,
        kind text not null check (kind in ('escalated','assigned','customer_reply','rating')),
        body text not null,
        created_at timestamptz not null default now(),
        read_at timestamptz
      );
      create index hd_notifications_user on hd_notifications(user_id, read_at, created_at desc);
    `,
  },
  {
    // G6: stored category per ticket, reply-time targets per workspace, ticket templates, auto-assign rules by category.
    id: "005-g6",
    up: `
      alter table hd_tickets add column if not exists category text;
      create index if not exists hd_tickets_category on hd_tickets(workspace_id, category);
      create table if not exists hd_settings (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        sla_urgent int not null default 1 check (sla_urgent between 1 and 336),
        sla_high int not null default 4 check (sla_high between 1 and 336),
        sla_normal int not null default 24 check (sla_normal between 1 and 336),
        sla_low int not null default 48 check (sla_low between 1 and 336)
      );
      create table if not exists hd_templates (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        subject text not null,
        body text not null,
        priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
        category text,
        created_at timestamptz not null default now(),
        unique (workspace_id, name)
      );
      create table if not exists hd_assign_rules (
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        category text not null,
        assignee_id uuid not null references core_users(id) on delete cascade,
        primary key (workspace_id, category)
      );
    `,
  },
];
