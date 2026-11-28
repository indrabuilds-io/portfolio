import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "StockPilot",
  icon: "tag",
  accent: "#0d9488",
  accent2: "#2563eb",
  tagline: "Always know what is on the shelf",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Overview", icon: "grid" },
  { href: "/app/products", label: "Products", icon: "tag" },
  { href: "/app/orders", label: "Orders", icon: "file" },
  { href: "/app/demand", label: "Demand", icon: "bolt" },
  { href: "/app/locations", label: "Locations", icon: "home" },
  { href: "/app/counts", label: "Stock counts", icon: "check" },
  { href: "/app/suppliers", label: "Suppliers", icon: "users" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New product", href: "/app/products" },
  { label: "New purchase order", href: "/app" },
  { label: "New supplier", href: "/app/suppliers" },
  { label: "Scan a barcode", href: "/app/products/scan" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Add products and suppliers with their lead times.",
    "Receive purchase orders with lot numbers and expiry dates.",
    "Ship orders: the first-expiring stock goes out first.",
    "Check reorder planning for what to order and by when."
  ],
  faq: [
    {
      q: "How is the order-by date worked out?",
      a: "From average daily sales over the last 30 days, the supplier’s lead time and 3 safety days; the reasons are shown."
    },
    {
      q: "Why does a count not show the expected quantity?",
      a: "Counts are blind, so the number typed is what is really on the shelf. Differences appear after counting."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "low_stock", label: "Stock falls to its reorder point" },
];
