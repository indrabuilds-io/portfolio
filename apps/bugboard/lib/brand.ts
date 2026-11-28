import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "BugBoard",
  icon: "bug",
  accent: "#dc2626",
  accent2: "#f97316",
  tagline: "Bug reports that get fixed",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Bugs", icon: "bug" },
  { href: "/app/overview", label: "Overview", icon: "grid" },
  { href: "/app/releases", label: "Releases", icon: "tag" },
  { href: "/app/projects", label: "Projects", icon: "folder" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "Report a bug", href: "/app/new" },
  { label: "New project", href: "/app/projects" },
  { label: "Add a release", href: "/app/releases" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Report a bug with steps and a marked-up screenshot.",
    "The report check lists what a developer still needs.",
    "Start work, then mark it fixed: the fix goes into the next release.",
    "Verify it — or reopen it with a reason."
  ],
  faq: [
    {
      q: "Why is a bug marked as a regression?",
      a: "It was reopened after its verified fix had shipped in a release."
    },
    {
      q: "Why do I need a reason to reopen?",
      a: "So the developer knows what still fails without asking."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "assigned", label: "A bug is assigned to you" },
  { key: "public_report", label: "A bug arrives from the public report form" },
];
