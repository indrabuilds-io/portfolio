import type { Migration } from "@p10/core/migrate.ts";

export type OrderKind = "purchase" | "sales";
export type OrderStatus = "draft" | "open" | "done" | "cancelled";

export const migrations: Migration[] = [
  {
    id: "001-inventory",
    up: `
      create table sp_suppliers (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        email text not null default '',
        lead_days integer not null default 7 check (lead_days between 0 and 365),
        created_at timestamptz not null default now()
      );
      create index sp_suppliers_ws on sp_suppliers(workspace_id);

      create table sp_products (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        sku text not null,
        name text not null,
        category text not null default '',
        unit text not null default 'pcs',
        cost_cents integer not null default 0 check (cost_cents >= 0),
        price_cents integer not null default 0 check (price_cents >= 0),
        reorder_point integer not null default 0 check (reorder_point >= 0),
        reorder_qty integer not null default 0 check (reorder_qty >= 0),
        supplier_id uuid references sp_suppliers(id) on delete set null,
        archived boolean not null default false,
        created_at timestamptz not null default now(),
        unique (workspace_id, sku)
      );
      create index sp_products_ws on sp_products(workspace_id);

      -- Stock ledger: current stock is the sum of all movements, so history and totals never disagree.
      create table sp_movements (
        id bigserial primary key,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        product_id uuid not null references sp_products(id) on delete cascade,
        qty integer not null check (qty <> 0),
        kind text not null check (kind in ('initial','receive','ship','adjust')),
        reason text not null default '',
        order_id uuid,
        user_name text not null,
        created_at timestamptz not null default now()
      );
      create index sp_movements_product on sp_movements(product_id, created_at);
      create index sp_movements_ws on sp_movements(workspace_id, created_at desc);

      create table sp_orders (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        kind text not null check (kind in ('purchase','sales')),
        number integer not null,
        status text not null default 'draft' check (status in ('draft','open','done','cancelled')),
        supplier_id uuid references sp_suppliers(id) on delete set null,
        customer text not null default '',
        note text not null default '',
        expected_on date,
        created_at timestamptz not null default now(),
        opened_at timestamptz,
        done_at timestamptz,
        unique (workspace_id, kind, number)
      );
      create index sp_orders_ws on sp_orders(workspace_id, kind, status);

      create table sp_order_lines (
        id uuid primary key default gen_random_uuid(),
        order_id uuid not null references sp_orders(id) on delete cascade,
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        product_id uuid not null references sp_products(id) on delete cascade,
        qty integer not null check (qty > 0),
        unit_cents integer not null check (unit_cents >= 0),
        unique (order_id, product_id)
      );
    `,
  },
  {
    // S1: several locations with transfers, and customer returns.
    id: "002-locations",
    up: `
      create table sp_locations (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        name text not null,
        position integer not null default 0,
        created_at timestamptz not null default now()
      );
      create index sp_locations_ws on sp_locations(workspace_id, position);
      insert into sp_locations (workspace_id, name)
        select distinct workspace_id, 'Main store' from sp_products;

      alter table sp_movements add column location_id uuid references sp_locations(id) on delete restrict,
        add column transfer_id uuid;
      update sp_movements m set location_id = l.id from sp_locations l where l.workspace_id = m.workspace_id and m.location_id is null;
      alter table sp_movements drop constraint if exists sp_movements_kind_check;
      alter table sp_movements add constraint sp_movements_kind_check check (kind in ('initial','receive','ship','adjust','transfer','return'));
      create index sp_movements_loc on sp_movements(product_id, location_id);

      alter table sp_orders add column location_id uuid references sp_locations(id) on delete set null;
      update sp_orders o set location_id = l.id from sp_locations l where l.workspace_id = o.workspace_id and o.location_id is null;

      create table sp_transfers (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        number integer not null,
        from_location uuid not null references sp_locations(id) on delete restrict,
        to_location uuid not null references sp_locations(id) on delete restrict,
        note text not null default '',
        user_name text not null,
        created_at timestamptz not null default now(),
        unique (workspace_id, number),
        check (from_location <> to_location)
      );

      create table sp_returns (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        product_id uuid not null references sp_products(id) on delete cascade,
        location_id uuid not null references sp_locations(id) on delete restrict,
        order_id uuid references sp_orders(id) on delete set null,
        qty integer not null check (qty > 0),
        condition text not null check (condition in ('restock','damaged')),
        reason text not null default '',
        customer text not null default '',
        user_name text not null,
        created_at timestamptz not null default now()
      );
      create index sp_returns_ws on sp_returns(workspace_id, created_at desc);
    `,
  },
  {
    // S1 part 2: batches with expiry dates, and stock counts.
    id: "003-batches-counts",
    up: `
      create table sp_batches (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        product_id uuid not null references sp_products(id) on delete cascade,
        code text not null,
        expires_on date,
        created_at timestamptz not null default now(),
        unique (product_id, code)
      );
      alter table sp_movements add column batch_id uuid references sp_batches(id) on delete set null;
      alter table sp_order_lines add column batch_code text not null default '', add column expires_on date;

      create table sp_counts (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null references core_workspaces(id) on delete cascade,
        number integer not null,
        location_id uuid not null references sp_locations(id) on delete cascade,
        status text not null default 'open' check (status in ('open','applied')),
        user_name text not null,
        created_at timestamptz not null default now(),
        applied_at timestamptz,
        unique (workspace_id, number)
      );
      create table sp_count_lines (
        count_id uuid not null references sp_counts(id) on delete cascade,
        product_id uuid not null references sp_products(id) on delete cascade,
        ledger integer not null,
        counted integer,
        primary key (count_id, product_id)
      );
    `,
  },
  {
    // G10: variants (own SKU + own stock, grouped under a parent) and barcodes.
    id: "004-variants-barcodes",
    up: `
      alter table sp_products add column parent_id uuid references sp_products(id) on delete cascade,
        add column options jsonb not null default '{}'::jsonb,
        add column barcode text not null default '';
      create index sp_products_parent on sp_products(parent_id);
      create unique index sp_products_barcode on sp_products(workspace_id, barcode) where barcode <> '';
    `,
  },
];
