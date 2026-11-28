import type { Migration } from "./migrate.ts";

/** Tables shared by every app (sign-in, workspaces, audit, teams, usage). Kept apart from migrate.ts so tests can load them. */
export const CORE_MIGRATIONS: Migration[] = [
  {
    id: "core-001",
    up: `
      create table if not exists core_users (
        id uuid primary key default gen_random_uuid(),
        app text not null,
        email text not null,
        name text not null,
        password_hash text,
        is_demo boolean not null default false,
        created_at timestamptz not null default now(),
        unique (app, email)
      );
      create table if not exists core_workspaces (
        id uuid primary key default gen_random_uuid(),
        app text not null,
        name text not null,
        is_demo boolean not null default false,
        created_at timestamptz not null default now()
      );
      create table if not exists core_members (
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        role text not null default 'owner',
        primary key (workspace_id, user_id)
      );
      create table if not exists core_sessions (
        token_hash text primary key,
        user_id uuid not null references core_users(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        expires_at timestamptz not null
      );
      create index if not exists core_sessions_user on core_sessions(user_id);
    `,
  },
  {
    // Account events (sign-in, export, deletion). No foreign keys: a deletion record must outlive the account.
    id: "core-002",
    up: `
      create table if not exists core_audit (
        id bigserial primary key,
        app text not null,
        workspace_id uuid,
        user_id uuid,
        action text not null,
        detail text not null default '',
        created_at timestamptz not null default now()
      );
      create index if not exists core_audit_user on core_audit(app, user_id, created_at desc);
    `,
  },
  {
    // Security + teams (G1): two-step sign-in, invites with roles, password reset, pending second step.
    id: "core-003",
    up: `
      alter table core_users add column if not exists totp_secret text;
      alter table core_users add column if not exists totp_on boolean not null default false;
      alter table core_members add column if not exists joined_at timestamptz not null default now();
      create table if not exists core_invites (
        token_hash text primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        email text not null,
        role text not null check (role in ('admin', 'member', 'viewer')),
        invited_by uuid references core_users(id) on delete set null,
        expires_at timestamptz not null,
        accepted_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index if not exists core_invites_ws on core_invites(workspace_id);
      create table if not exists core_resets (
        token_hash text primary key,
        user_id uuid not null references core_users(id) on delete cascade,
        expires_at timestamptz not null,
        used_at timestamptz,
        created_at timestamptz not null default now()
      );
      create table if not exists core_mfa_pending (
        token_hash text primary key,
        user_id uuid not null references core_users(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        tries int not null default 0,
        expires_at timestamptz not null
      );
    `,
  },
  {
    // G2: anonymous usage events (no user, workspace or text — only which feature, which screen shape, when) and feature flags.
    id: "core-004",
    up: `
      create table if not exists core_events (
        id bigserial primary key,
        app text not null,
        name text not null,
        path text not null default '',
        created_at timestamptz not null default now()
      );
      create index if not exists core_events_app on core_events(app, name, created_at desc);
      create table if not exists core_flags (
        app text not null,
        key text not null,
        enabled boolean not null,
        note text not null default '',
        updated_at timestamptz not null default now(),
        primary key (app, key)
      );
    `,
  },
  {
    // G2b: in-app feedback to the developer. Real accounts: tied to the person (deleted with them, in their data export).
    // Demo visitors: stored without user or workspace, so it survives the 24-hour demo reset and identifies nobody.
    id: "core-005",
    up: `
      create table if not exists core_feedback (
        id bigserial primary key,
        app text not null,
        user_id uuid references core_users(id) on delete cascade,
        workspace_id uuid references core_workspaces(id) on delete cascade,
        kind text not null check (kind in ('idea', 'problem', 'praise')),
        page text not null default '',
        message text not null,
        created_at timestamptz not null default now()
      );
      create index if not exists core_feedback_app on core_feedback(app, created_at desc);
      create index if not exists core_feedback_user on core_feedback(user_id);
    `,
  },
  {
    // G2c: one row per Claude attempt (tokens and estimated cost, no prompt text) and thumbs up/down on AI output.
    // Both belong to the workspace and are deleted with it; a rating is also deleted with the person who gave it.
    id: "core-006",
    up: `
      create table if not exists core_ai_usage (
        id bigserial primary key,
        app text not null,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        feature text not null,
        outcome text not null check (outcome in ('ok', 'limit', 'error', 'off')),
        model text not null default '',
        input_tokens int not null default 0,
        output_tokens int not null default 0,
        cost_micros bigint,
        created_at timestamptz not null default now()
      );
      create index if not exists core_ai_usage_ws on core_ai_usage(workspace_id, created_at desc);
      create table if not exists core_ai_ratings (
        id bigserial primary key,
        app text not null,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        feature text not null,
        ref text not null,
        source text not null check (source in ('ai', 'built-in')),
        rating smallint not null check (rating in (-1, 1)),
        created_at timestamptz not null default now(),
        unique (user_id, feature, ref)
      );
      create index if not exists core_ai_ratings_ws on core_ai_ratings(workspace_id, created_at desc);
    `,
  },
  {
    // G2d: getting-started checklist. One row per step a person has visited, plus "__skipped" / "__done".
    id: "core-007",
    up: `
      create table if not exists core_onboarding (
        user_id uuid not null references core_users(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        app text not null,
        step text not null,
        done_at timestamptz not null default now(),
        primary key (user_id, workspace_id, step)
      );
    `,
  },
  {
    // G2e: shared in-app notifications (apps without their own) and per-person preferences.
    id: "core-008",
    up: `
      create table if not exists core_notifications (
        id bigserial primary key,
        app text not null,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        user_id uuid not null references core_users(id) on delete cascade,
        kind text not null,
        body text not null,
        href text not null default '/app',
        dedupe text,
        created_at timestamptz not null default now(),
        read_at timestamptz
      );
      create index if not exists core_notifications_user on core_notifications(user_id, workspace_id, created_at desc);
      create table if not exists core_prefs (
        user_id uuid not null references core_users(id) on delete cascade,
        app text not null,
        time_zone text,
        muted text[] not null default '{}',
        start_page text,
        updated_at timestamptz not null default now(),
        primary key (user_id, app)
      );
    `,
  },
  {
    // G2f: saved filters — a name for a list's query string, per person.
    id: "core-009",
    up: `
      create table if not exists core_saved_views (
        id bigserial primary key,
        user_id uuid not null references core_users(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        app text not null,
        path text not null,
        name text not null,
        query text not null,
        created_at timestamptz not null default now(),
        unique (user_id, workspace_id, path, name)
      );
    `,
  },
];
