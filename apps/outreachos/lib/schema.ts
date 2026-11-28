import type { Migration } from "@p10/core/migrate.ts";

export const LEVELS = ["learning", "working", "strong"] as const;
export type Level = (typeof LEVELS)[number];

export const migrations: Migration[] = [
  {
    // O1: candidate profile (skills with evidence, portfolio projects) and saved jobs.
    id: "001-profile-jobs",
    up: `
      create table oo_profile (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        name text not null default '',
        headline text not null default '',
        location text not null default '',
        timezone text not null default '',
        years_experience numeric(4,1),
        github_url text not null default '',
        portfolio_url text not null default '',
        summary text not null default '',
        updated_at timestamptz not null default now()
      );

      create table oo_skills (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        level text not null default 'working' check (level in ('learning','working','strong')),
        evidence text not null default '',
        created_at timestamptz not null default now()
      );
      create unique index oo_skills_name on oo_skills(workspace_id, lower(name));

      create table oo_projects (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        description text not null default '',
        live_url text not null default '',
        github_url text not null default '',
        tech text[] not null default '{}',
        position integer not null default 0,
        created_at timestamptz not null default now()
      );

      create table oo_jobs (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        title text not null,
        company text not null,
        location text not null default '',
        remote text not null default 'unknown' check (remote in ('remote','hybrid','onsite','unknown')),
        salary text not null default '',
        seniority text not null default 'unknown',
        min_years integer,
        skills text[] not null default '{}',
        description text not null default '',
        source_url text not null default '',
        source text not null default 'paste' check (source in ('paste','csv','manual')),
        fingerprint text not null,
        status text not null default 'saved',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (workspace_id, fingerprint)
      );
      create index oo_jobs_ws on oo_jobs(workspace_id, created_at desc);
    `,
  },
  {
    // O2: what the person confirmed with the employer overrides the text check (both are kept).
    id: "002-eligibility-check",
    up: `
      alter table oo_jobs
        add column eligibility_confirmed text check (eligibility_confirmed in ('yes','no')),
        add column eligibility_note text not null default '',
        add column eligibility_confirmed_at timestamptz;
    `,
  },
  {
    // O4: pipeline stages with history, follow-up reminders and contacts.
    id: "003-pipeline",
    up: `
      update oo_jobs set status = 'saved' where status not in ('saved','applied','interview','offer','rejected','withdrawn');
      alter table oo_jobs add constraint oo_jobs_status check (status in ('saved','applied','interview','offer','rejected','withdrawn'));

      create table oo_stage_history (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid not null references oo_jobs(id) on delete cascade,
        from_stage text,
        to_stage text not null,
        note text not null default '',
        at timestamptz not null default now()
      );
      create index oo_stage_history_job on oo_stage_history(job_id, at desc);

      create table oo_reminders (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid references oo_jobs(id) on delete cascade,
        text text not null,
        due_date date not null,
        auto boolean not null default false,
        done_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index oo_reminders_ws on oo_reminders(workspace_id, done_at, due_date);

      create table oo_contacts (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid references oo_jobs(id) on delete set null,
        name text not null,
        role text not null default '',
        company text not null default '',
        email text not null default '',
        link text not null default '',
        notes text not null default '',
        created_at timestamptz not null default now()
      );
      create index oo_contacts_ws on oo_contacts(workspace_id, created_at desc);
    `,
  },
  {
    // O5: drafts that need approval, pasted replies, interview prep notes and offers.
    id: "004-assist",
    up: `
      create table oo_drafts (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid not null references oo_jobs(id) on delete cascade,
        kind text not null check (kind in ('cover_letter','message')),
        body text not null,
        approved_at timestamptz,
        updated_at timestamptz not null default now(),
        unique (job_id, kind)
      );
      create table oo_replies (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid not null references oo_jobs(id) on delete cascade,
        body text not null,
        kind text not null,
        evidence text not null default '',
        received_at timestamptz not null default now()
      );
      create index oo_replies_job on oo_replies(job_id, received_at desc);
      alter table oo_jobs add column prep_notes text not null default '';
      create table oo_offers (
        job_id uuid primary key references oo_jobs(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        amount numeric(14,2),
        currency text not null default 'USD',
        period text not null default 'year' check (period in ('year','month','hour')),
        contract text not null default 'unknown' check (contract in ('employee','contractor','unknown')),
        hours text not null default '',
        leave_days integer,
        benefits text not null default '',
        deadline date,
        notes text not null default '',
        updated_at timestamptz not null default now()
      );
    `,
  },
  {
    // O6: where jobs come from, with the person's own terms check; feed files only from checked sources.
    id: "005-sources",
    up: `
      create table oo_sources (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        url text not null default '',
        kind text not null default 'job_board' check (kind in ('career_page','job_board','referral','other')),
        terms_checked boolean not null default false,
        terms_note text not null default '',
        checked_at timestamptz,
        created_at timestamptz not null default now()
      );
      alter table oo_jobs add column source_id uuid references oo_sources(id) on delete set null;
      alter table oo_jobs drop constraint if exists oo_jobs_source_check;
      alter table oo_jobs add constraint oo_jobs_source_check check (source in ('paste','csv','manual','feed'));
    `,
  },
  {
    // G15a: posting date (freshness), company records, a daily application limit.
    id: "006-g15a",
    up: `
      alter table oo_jobs add column if not exists posted_on date;
      alter table oo_profile add column if not exists daily_limit integer not null default 10 check (daily_limit between 1 and 50);
      create table if not exists oo_companies (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        website text not null default '',
        background text not null default '',
        hiring text not null default 'unknown' check (hiring in ('hiring','paused','unknown')),
        verified boolean not null default false,
        verify_note text not null default '',
        created_at timestamptz not null default now()
      );
      create unique index if not exists oo_companies_name on oo_companies(workspace_id, lower(name));
      alter table oo_jobs add column if not exists company_id uuid references oo_companies(id) on delete set null;
    `,
  },
  {
    // G15b: resume and reply drafts (same approval as cover letters), interview rounds, timed mock-interview practice.
    id: "007-g15b",
    up: `
      alter table oo_drafts drop constraint if exists oo_drafts_kind_check;
      alter table oo_drafts add constraint oo_drafts_kind_check check (kind in ('cover_letter','message','resume','reply'));
      create table if not exists oo_rounds (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid not null references oo_jobs(id) on delete cascade,
        name text not null,
        kind text not null default 'other' check (kind in ('screen','technical','take_home','onsite','final','other')),
        scheduled_on date,
        outcome text not null default 'pending' check (outcome in ('pending','passed','not_passed','cancelled')),
        notes text not null default '',
        created_at timestamptz not null default now()
      );
      create index if not exists oo_rounds_job on oo_rounds(job_id, scheduled_on);
      create table if not exists oo_practice (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        job_id uuid not null references oo_jobs(id) on delete cascade,
        question text not null,
        seconds integer not null check (seconds between 0 and 3600),
        limit_seconds integer not null check (limit_seconds between 30 and 1800),
        notes text not null default '',
        created_at timestamptz not null default now()
      );
    `,
  },
];
