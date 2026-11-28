import type { Migration } from "@p10/core/migrate.ts";

export const migrations: Migration[] = [
  {
    id: "001-invoicing",
    up: `
      create table iv_settings (
        workspace_id uuid primary key references core_workspaces(id) on delete cascade,
        business_name text not null,
        address text not null default '',
        email text not null default '',
        tax_id text not null default '',
        payment_details text not null default '',
        default_tax numeric(5,2) not null default 0,
        terms_days integer not null default 14 check (terms_days between 0 and 365),
        prefix text not null default 'INV-',
        currency text not null default 'USD'
      );

      create table iv_clients (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        email text not null default '',
        address text not null default '',
        created_at timestamptz not null default now()
      );
      create index iv_clients_ws on iv_clients(workspace_id);

      create table iv_invoices (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        number integer not null,
        client_id uuid references iv_clients(id) on delete set null,
        issue_date date not null,
        due_date date not null,
        base text not null default 'draft' check (base in ('draft','sent','void')),
        notes text not null default '',
        token text not null unique,
        sent_at timestamptz,
        viewed_at timestamptz,
        created_at timestamptz not null default now(),
        unique (workspace_id, number)
      );
      create index iv_invoices_ws on iv_invoices(workspace_id, issue_date desc);

      create table iv_lines (
        id uuid primary key default gen_random_uuid(),
        invoice_id uuid not null references iv_invoices(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        position integer not null,
        description text not null,
        qty numeric(10,2) not null check (qty > 0),
        unit_cents integer not null check (unit_cents >= 0),
        tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100)
      );
      create index iv_lines_invoice on iv_lines(invoice_id, position);

      create table iv_payments (
        id uuid primary key default gen_random_uuid(),
        invoice_id uuid not null references iv_invoices(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        amount_cents integer not null check (amount_cents > 0),
        paid_on date not null,
        method text not null default 'Bank transfer',
        created_at timestamptz not null default now()
      );
      create index iv_payments_invoice on iv_payments(invoice_id);

      create table iv_expenses (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        spent_on date not null,
        vendor text not null,
        category text not null,
        amount_cents integer not null check (amount_cents > 0),
        note text not null default '',
        created_at timestamptz not null default now()
      );
      create index iv_expenses_ws on iv_expenses(workspace_id, spent_on desc);
    `,
  },
  {
    id: "002-tracker",
    up: `
      create table iv_reminders (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        invoice_id uuid not null references iv_invoices(id) on delete cascade,
        step text not null check (step in ('before','due','late7','late14','late30')),
        status text not null check (status in ('sent','skipped')),
        subject text not null default '',
        body text not null default '',
        user_name text not null default '',
        done_on date not null default current_date,
        created_at timestamptz not null default now(),
        unique (invoice_id, step)
      );
      create index iv_reminders_ws on iv_reminders(workspace_id);

      create table iv_activity (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        invoice_id uuid references iv_invoices(id) on delete set null,
        client_id uuid references iv_clients(id) on delete set null,
        kind text not null,
        text text not null,
        user_name text not null default '',
        created_at timestamptz not null default now()
      );
      create index iv_activity_ws on iv_activity(workspace_id, created_at desc);
    `,
  },
  {
    id: "003-estimates-credits-recurring",
    up: `
      alter table iv_invoices add column kind text not null default 'invoice' check (kind in ('invoice','estimate','credit'));
      alter table iv_invoices drop constraint iv_invoices_workspace_id_number_key;
      alter table iv_invoices add constraint iv_invoices_kind_number unique (workspace_id, kind, number);
      -- estimate → the invoice it became; invoice → the estimate it came from; credit note → the invoice it credits
      alter table iv_invoices add column related_id uuid references iv_invoices(id) on delete set null;
      alter table iv_invoices add column accepted_at timestamptz;
      alter table iv_invoices add column declined_at timestamptz;
      alter table iv_settings add column estimate_prefix text not null default 'EST-';
      alter table iv_settings add column credit_prefix text not null default 'CN-';

      create table iv_schedules (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        template_id uuid not null references iv_invoices(id) on delete cascade,
        every_months integer not null check (every_months in (1, 3, 6, 12)),
        anchor_day integer not null check (anchor_day between 1 and 31),
        next_on date not null,
        active boolean not null default true,
        created_at timestamptz not null default now(),
        unique (template_id)
      );
      create index iv_schedules_ws on iv_schedules(workspace_id);
      alter table iv_invoices add column schedule_id uuid references iv_schedules(id) on delete set null;
    `,
  },
  {
    // G12a: currency per client and per invoice (never converted), invoice templates, one payment split across invoices.
    id: "004-currency-templates-receipts",
    up: `
      alter table iv_clients add column currency text;
      alter table iv_invoices add column currency text not null default '';
      update iv_invoices i set currency = s.currency from iv_settings s where s.workspace_id = i.workspace_id and i.currency = '';
      update iv_invoices set currency = 'USD' where currency = '';

      create table iv_templates (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        notes text not null default '',
        lines jsonb not null,
        created_at timestamptz not null default now()
      );
      create index iv_templates_ws on iv_templates(workspace_id, name);

      create table iv_receipts (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        client_id uuid references iv_clients(id) on delete set null,
        currency text not null,
        amount_cents integer not null check (amount_cents > 0),
        paid_on date not null,
        method text not null default 'Bank transfer',
        user_name text not null default '',
        created_at timestamptz not null default now()
      );
      create index iv_receipts_ws on iv_receipts(workspace_id, paid_on desc);
      alter table iv_payments add column receipt_id uuid references iv_receipts(id) on delete cascade;
    `,
  },
  {
    // G12b: bank statement lines matched to payments (reconciliation).
    id: "005-bank-lines",
    up: `
      create table iv_bank_imports (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        file_name text not null,
        currency text not null,
        added integer not null,
        duplicates integer not null,
        skipped integer not null,
        user_name text not null default '',
        created_at timestamptz not null default now()
      );
      create table iv_bank_lines (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        import_id uuid not null references iv_bank_imports(id) on delete cascade,
        booked_on date not null,
        description text not null,
        amount_cents integer not null check (amount_cents > 0),
        currency text not null,
        status text not null default 'open' check (status in ('open','matched','ignored')),
        payment_id uuid references iv_payments(id) on delete set null,
        decided_by text not null default '',
        decided_at timestamptz,
        unique (workspace_id, booked_on, amount_cents, description, currency)
      );
      create index iv_bank_lines_ws on iv_bank_lines(workspace_id, status, booked_on desc);
      create unique index iv_bank_lines_payment on iv_bank_lines(payment_id) where payment_id is not null;
    `,
  },
];
