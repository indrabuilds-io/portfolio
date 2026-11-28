import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "OutreachOS",
  icon: "briefcase",
  accent: "#0d9488",
  accent2: "#2563eb",
  tagline: "An evidence-based remote job search",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Jobs", icon: "briefcase" },
  { href: "/app/pipeline", label: "Pipeline", icon: "grid" },
  { href: "/app/companies", label: "Companies", icon: "briefcase" },
  { href: "/app/contacts", label: "Contacts", icon: "chat" },
  { href: "/app/offers", label: "Offers", icon: "star" },
  { href: "/app/jobs/new", label: "Add jobs", icon: "plus" },
  { href: "/app/sources", label: "Sources", icon: "shield" },
  { href: "/app/profile", label: "My profile", icon: "users" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "Add jobs", href: "/app/jobs/new" },
  { label: "New contact", href: "/app/contacts" },
  { label: "New source", href: "/app/sources" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Fill in your profile, skills and projects.",
    "Paste a job post or import a list.",
    "Read eligibility (with the sentence that proves it) and your match.",
    "Track the application; approve drafts before you copy and use them."
  ],
  faq: [
    {
      q: "Why does a job say “Not stated”?",
      a: "The post does not say clearly who may apply, so the app does not guess."
    },
    {
      q: "Does the app apply or send messages for me?",
      a: "Never. You approve drafts and copy them yourself."
    },
    {
      q: "Why was a feed import refused?",
      a: "A source must be marked as checked against that site’s terms before its feed file can be imported."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "reminder_due", label: "A follow-up is due" },
];
