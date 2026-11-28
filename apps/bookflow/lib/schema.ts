import type { Migration } from "@p10/core/migrate.ts";

export const migrations: Migration[] = [
  {
    id: "001-booking",
    up: `
      create table bf_settings (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        business_name text not null,
        timezone text not null default 'UTC',
        buffer_min integer not null default 10 check (buffer_min between 0 and 120),
        notice_hours integer not null default 2 check (notice_hours between 0 and 168),
        horizon_days integer not null default 30 check (horizon_days between 1 and 365),
        step_min integer not null default 30 check (step_min in (15, 30, 60))
      );

      create table bf_services (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        description text not null default '',
        duration_min integer not null check (duration_min between 5 and 480),
        price_cents integer not null default 0 check (price_cents >= 0),
        color text not null default '#f97316',
        active boolean not null default true,
        created_at timestamptz not null default now()
      );
      create index bf_services_ws on bf_services(workspace_id);

      create table bf_hours (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        weekday integer not null check (weekday between 0 and 6),
        start_min integer not null check (start_min between 0 and 1440),
        end_min integer not null check (end_min between 0 and 1440),
        check (end_min > start_min)
      );
      create index bf_hours_ws on bf_hours(workspace_id, weekday);

      create table bf_days_off (
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        day date not null,
        note text not null default '',
        primary key (workspace_id, day)
      );

      create table bf_bookings (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        service_id uuid references bf_services(id) on delete set null,
        service_name text not null,
        starts_at timestamptz not null,
        ends_at timestamptz not null,
        customer_name text not null,
        customer_email text not null,
        notes text not null default '',
        status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
        source text not null default 'online' check (source in ('online','manual')),
        token text not null unique,
        created_at timestamptz not null default now(),
        cancelled_at timestamptz,
        check (ends_at > starts_at)
      );
      create index bf_bookings_ws on bf_bookings(workspace_id, starts_at);
    `,
  },
  {
    // B1: staff with their own hours, customers, no-shows, rescheduling, cancellation window, group capacity.
    id: "002-staff-customers",
    up: `
      create table bf_staff (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        color text not null default '#ea580c',
        active boolean not null default true,
        position integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index bf_staff_ws on bf_staff(workspace_id, position);
      alter table bf_hours add column staff_id uuid references bf_staff(id) on delete cascade;
      alter table bf_bookings add column staff_id uuid references bf_staff(id) on delete set null,
        add column reschedule_count integer not null default 0;
      alter table bf_bookings drop constraint if exists bf_bookings_status_check;
      alter table bf_bookings add constraint bf_bookings_status_check check (status in ('confirmed','cancelled','no_show'));
      alter table bf_settings add column cancel_hours integer not null default 24 check (cancel_hours between 0 and 168);
      alter table bf_services add column capacity integer not null default 1 check (capacity between 1 and 50);

      -- Every existing business gets one staff member who owns its current hours and bookings.
      insert into bf_staff (workspace_id, name) select workspace_id, business_name from bf_settings;
      update bf_hours h set staff_id = s.id from bf_staff s where s.workspace_id = h.workspace_id and h.staff_id is null;
      update bf_bookings b set staff_id = s.id from bf_staff s where s.workspace_id = b.workspace_id and b.staff_id is null;

      create table bf_customers (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        email text not null,
        name text not null,
        notes text not null default '',
        created_at timestamptz not null default now(),
        unique (workspace_id, email)
      );
      insert into bf_customers (workspace_id, email, name, created_at)
        select distinct on (workspace_id, lower(customer_email)) workspace_id, lower(customer_email), customer_name, created_at
        from bf_bookings order by workspace_id, lower(customer_email), created_at;
    `,
  },
  {
    // B1 part 2: messages wait in an outbox until email is set up; waitlist for full days.
    id: "003-outbox-waitlist",
    up: `
      create table bf_outbox (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        booking_id uuid references bf_bookings(id) on delete cascade,
        kind text not null check (kind in ('confirmation','reminder','moved','cancelled','waitlist')),
        to_email text not null,
        subject text not null,
        body text not null,
        send_after timestamptz not null default now(),
        cancelled_at timestamptz,
        sent_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index bf_outbox_ws on bf_outbox(workspace_id, send_after desc);

      create table bf_waitlist (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        service_id uuid not null references bf_services(id) on delete cascade,
        day date not null,
        name text not null,
        email text not null,
        notified_at timestamptz,
        created_at timestamptz not null default now(),
        unique (workspace_id, service_id, day, email)
      );
      create index bf_waitlist_day on bf_waitlist(workspace_id, day);
    `,
  },
  {
    // G9: custom booking-form questions, shared resources (rooms/equipment), answers + resources kept on each booking.
    id: "004-g9",
    up: `
      create table bf_questions (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        service_id uuid references bf_services(id) on delete cascade,
        label text not null,
        kind text not null default 'text' check (kind in ('text','long','choice','yes_no')),
        options text[] not null default '{}',
        required boolean not null default false,
        position integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index bf_questions_ws on bf_questions(workspace_id, position);
      create table bf_resources (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        kind text not null default 'room' check (kind in ('room','equipment')),
        quantity integer not null default 1 check (quantity between 1 and 50),
        active boolean not null default true,
        created_at timestamptz not null default now()
      );
      create unique index bf_resources_name on bf_resources(workspace_id, lower(name));
      create table bf_service_resources (
        service_id uuid not null references bf_services(id) on delete cascade,
        resource_id uuid not null references bf_resources(id) on delete cascade,
        primary key (service_id, resource_id)
      );
      alter table bf_bookings add column answers jsonb not null default '[]',
        add column resource_ids uuid[] not null default '{}';
    `,
  },
];
