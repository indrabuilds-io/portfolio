import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "InvoiceFlow",
  icon: "mail",
  accent: "#4f46e5",
  accent2: "#06b6d4",
  tagline: "Get paid faster, with less admin",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Overview", icon: "grid" },
  { href: "/app/invoices", label: "Invoices", icon: "file" },
  { href: "/app/estimates", label: "Estimates", icon: "briefcase" },
  { href: "/app/recurring", label: "Recurring", icon: "clock" },
  { href: "/app/reminders", label: "Reminders", icon: "bell" },
  { href: "/app/clients", label: "Clients", icon: "users" },
  { href: "/app/expenses", label: "Expenses", icon: "tag" },
  { href: "/app/bank", label: "Bank matching", icon: "check" },
  { href: "/app/reports", label: "Reports", icon: "file" },
  { href: "/app/activity", label: "Activity", icon: "list" },
  { href: "/app/settings", label: "Settings", icon: "settings" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New invoice", href: "/app/invoices" },
  { label: "New estimate", href: "/app/estimates" },
  { label: "New client", href: "/app/clients" },
  { label: "Add an expense", href: "/app/expenses" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Add a client, then send an estimate; the client can accept it online.",
    "Turn the accepted estimate into an invoice.",
    "The tracker plans reminders and drafts each one for you.",
    "Record payments; late-payment risk is explained."
  ],
  faq: [
    {
      q: "Does the app email my clients?",
      a: "No. Reminders are drafted; send them yourself, then mark them “I sent it”."
    },
    {
      q: "When is a recurring invoice made?",
      a: "On its schedule date, as a draft for you to check and send. It is never sent on its own."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "invoice_viewed", label: "A client opens an invoice" },
  { key: "estimate_accepted", label: "A client accepts an estimate" },
];
