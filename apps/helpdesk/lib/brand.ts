import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "HelpDesk Lite",
  icon: "chat",
  accent: "#0b84e8",
  accent2: "#5b5cf0",
  tagline: "Every customer question, one calm inbox",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Inbox", icon: "mail" },
  { href: "/app/customers", label: "Customers", icon: "briefcase" },
  { href: "/app/notifications", label: "Notifications", icon: "bell" },
  { href: "/app/overview", label: "Overview", icon: "grid" },
  { href: "/app/kb", label: "Knowledge base", icon: "file" },
  { href: "/app/replies", label: "Saved replies", icon: "chat" },
  { href: "/app/team", label: "Team", icon: "users" },
  { href: "/app/portal", label: "Support form", icon: "external" },
  { href: "/app/settings", label: "Settings", icon: "settings" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New ticket", href: "/app/new" },
  { label: "New help article", href: "/app/kb/new" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Customers write in through the public form or help centre.",
    "Each ticket shows similar past tickets and matching help articles.",
    "Take the ticket, review the drafted reply and send it.",
    "Overdue tickets escalate; customers rate the answer once it is solved."
  ],
  faq: [
    {
      q: "Why was a ticket escalated?",
      a: "It passed the first-reply target for its priority (set on Settings; by default urgent 1 hour, high 4, normal 24, low 48) and the team was notified."
    },
    {
      q: "Can customers see internal notes?",
      a: "No. Notes and their files are visible to the signed-in team only."
    },
    {
      q: "Are replies emailed to customers?",
      a: "Not yet: email is connected at launch. Customers see replies on their ticket page."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "escalated", label: "A ticket is escalated" },
  { key: "assigned", label: "A ticket is assigned to you" },
  { key: "customer_reply", label: "A customer replies" },
  { key: "rating", label: "A customer rates an answer" },
];
