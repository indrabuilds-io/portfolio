import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "TeamBoard",
  icon: "grid",
  accent: "#7656fb",
  accent2: "#e9479a",
  tagline: "Plan the work, see it move",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Projects", icon: "grid" },
  { href: "/app/dashboard", label: "Dashboard", icon: "home" },
  { href: "/app/next", label: "Next best action", icon: "bolt" },
  { href: "/app/my", label: "My tasks", icon: "check" },
  { href: "/app/notifications", label: "Notifications", icon: "bell" },
  { href: "/app/team", label: "Team", icon: "users" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New project", href: "/app" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Create a project from a template or blank.",
    "Add tasks with dates, dependencies and milestones.",
    "Open “My next best action” to see what to do first, and why.",
    "Move work across the board; the report shows risks before the deadline."
  ],
  faq: [
    {
      q: "Why can’t I add this dependency?",
      a: "It would make a loop (a task waiting on itself), so it is refused."
    },
    {
      q: "Why is this task first in my list?",
      a: "The reasons are written next to it: late, due soon, priority, blocks others, already started."
    },
    {
      q: "When does a repeating task come back?",
      a: "When you finish it, the next copy is made with the next due date."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "mention", label: "Someone @mentions you" },
  { key: "assigned", label: "A task is assigned to you" },
];
